;;;
;;; eus2mujoco.l
;;;
;;; kxreusのネイティブbody-basedロボットモデル(make-kxr-robot :model nil)
;;; から、外部ツールを一切使わず、直接MuJoCo XML(MJCF)ファイル+STL
;;; メッシュを生成する。mujoco2eus.l(逆方向)と対になる。
;;;
;;; 注意: 既存の~/kxreus/eus2mjcf.l(cascaded-linkに:dump-mjcfを追加する
;;; 汎用ツール)は意図的に使わず、新規に書き直している(ユーザ指示)。
;;; メッシュ(STL)書き出しはeus2urdf.lのlink-local-faces/write-stl-*と
;;; 完全に同じ処理(フォーマットに依存しない)なので、それをrequireして
;;; 再利用する。
;;;
;;; MJCFはURDFと同じくm/kg/radがSI単位なので、単位変換はeus2urdf.lと
;;; 全く同じ(mm2m/g2kg/gmm2-2-kgm2/deg2rad)。慣性テンソルはURDFの
;;; ixx/ixy/.../izzではなく、MuJoCoのfullinertia(ixx iyy izz ixy ixz iyz
;;; の順)属性でそのまま指定できる(主軸分解して:quatで向きを別途書く
;;; 必要が無く、実装がシンプルになる)。
;;;
;;; MJCFはURDFと違い<body>を親子関係のまま入れ子にするツリー構造なので、
;;; ジョイントの親子関係からリンクの木を作り、ルートから再帰的に書き出す。
;;; <body>の位置(pos)・向き(quat)は「親リンク自身の座標系から見た
;;; 相対位置」(eus2urdf.lの<joint><origin>と同じ規約)。
;;;
;;; 使い方:
;;;   (require :eus2mujoco)
;;;   (native-robot-to-mujoco-file "kxrl2l2a6h2")
;;;   ;; -> ~/kxreus/eusmjcf/kxrl2l2a6h2.xml
;;;   ;; -> ~/kxreus/eusmjcf/meshes/kxrl2l2a6h2/<link>.stl (各リンク1個)
;;;
(require :kxrmodels)
(require :eus2urdf) ;; link-local-faces/dump-link-mesh-stlを再利用するため

(provide :eus2mujoco)

;; t のとき walking-kxr-rl (mjlab) の学習用 MJCF の形で書き出す (native-robot-to-mujoco-file の :train t):
;;   ルートは <freejoint name="floating_base"/>、関節は range だけ (減衰・摩擦は書かない。
;;   アクチュエータは学習側が付ける)、リンクごとに見た目用 (group 2・接触なし, <link>_visual0) と
;;   当たり判定用 (group 3, <link>_collision0) の 2 つの geom、メッシュは assets/<link>.stl、
;;   既定の geom は contype 2 / conaffinity 1 (自己衝突なし・床とは接触)、床とアクチュエータは書かない。
(defvar *mjcf-train-style* nil)

;; ---- ツリー構造の構築 ----

(defun mjcf-children-alist (joints)
  ;; ((parent-name . (joint1 joint2 ...)) ...) 、親リンク名で子jointを
  ;; グループ化。
  (let (alist)
    (dolist (j joints)
      (let* ((pname (eus-name-string (send j :parent-link)))
             (cell (assoc pname alist :test #'string=)))
        (if cell
            (setf (cdr cell) (append (cdr cell) (list j)))
          (push (cons pname (list j)) alist))))
    (nreverse alist)))

(defun mjcf-joint-type (joint)
  (cond ((derivedp joint rotational-joint) "hinge")
        ((derivedp joint linear-joint) "slide")
        (t (error "eus2mujoco: unsupported joint class ~A" (class joint)))))

;; ---- <body>1個ぶん(再帰) ----

(defun mjcf-path-dirname (path)
  ;; "a/b/c.xml" -> "a/b" (この EusLisp の position には :from-end が無いので後ろから探す)
  (let ((i (1- (length path))))
    (while (and (>= i 0) (not (= (elt path i) #\/))) (decf i))
    (if (< i 0) "." (subseq path 0 i))))

(defun make-indent-string (n)
  ;; make-stringの:initial-elementがEusLispでは正しく動かない
  ;; (実機確認済み)ため、自前でスペースを積む。
  (let ((s ""))
    (dotimes (i n) (setq s (concatenate string s " ")))
    s))

;; 学習用 MJCF の当たり判定を、リンクの部品 (body) ごとの凸包にする (2026-12-27)。
;; リンク全体を 1 つの STL にすると MuJoCo はその凸包で当たりを取るので、サーボと金具のすき間まで
;; 埋まった太い形になる (kxrl2g: 胴の凸包が腰の幅いっぱいに z=-3.6 cm まで埋まり、股の金具が 1.6 cm めり込む)。
;; nil にすると前のリンク 1 個の当たり判定に戻す。
(defvar *mjcf-collision-per-body* t)
;; これより小さい部品 (外接箱の対角, mm) は当たり判定に入れない (ねじ・ナット・LED など)
(defvar *mjcf-collision-min-size* 6.0)

(defun mjcf-collision-bodies (link)
  "当たり判定に使う link の部品の列。部品が 1 個以下ならリンク全体の 1 個 (nil を返す)"
  (when *mjcf-collision-per-body*
    (let ((bs (remove-if-not
               #'(lambda (b) (let ((bx (send b :box))) (> (norm (v- (send bx :maxpoint) (send bx :minpoint))) *mjcf-collision-min-size*)))
               (send link :bodies))))
      (if (> (length bs) 1) bs nil))))

(defun dump-link-collision-stls (link mesh-dir)
  "部品ごとの <link>_c<k>.stl を書いて、その数を返す (0 = リンク全体の STL を使う)"
  (let ((bs (mjcf-collision-bodies link)) (lname (eus-name-string link))
        (link-inv (send (send link :worldcoords) :inverse-transformation)) (k 0))
    (dolist (body bs)
      (let* ((fine (and (find-method body :glvertices) (send body :glvertices)))
             (glv (if fine (gl::make-glvertices-from-faces (send fine :faces) :material (send fine :get-meshinfo :material 0))
                    (gl::make-glvertices-from-faceset body)))
             faces)
        (send glv :set-offset link-inv)
        (setq faces (send glv :faces))
        (with-open-file (f (format nil "~A/~A_c~A.stl" mesh-dir lname k) :direction :output :if-exists :supersede)
          (geometry::write-stl-header f (length faces))
          (dolist (face faces) (geometry::write-stl-face f face :scale 0.001)))
        (incf k)))
    k))

(defvar *mjcf-collision-count* nil) ;; link 名 -> 部品の当たり判定の数

(defun dump-mjcf-body (strm link incoming-joint children-alist indent mesh-relpath)
  (let* ((lname (eus-name-string link))
         (pad (make-indent-string indent)))
    (format strm "~A<body name=\"~A\"" pad lname)
    (if incoming-joint
        (let* ((rel (send (send (send incoming-joint :parent-link) :worldcoords)
                          :transformation (send link :worldcoords)))
               (pos (mm2m-vec (send rel :worldpos)))
               (q (matrix2quaternion (send rel :worldrot))))
          (format strm " pos=\"~A ~A ~A\"" (fmt-f (elt pos 0)) (fmt-f (elt pos 1)) (fmt-f (elt pos 2)))
          (unless (and (< (abs (- (elt q 0) 1.0)) 1e-6))
            (format strm " quat=\"~A ~A ~A ~A\"" (fmt-f (elt q 0)) (fmt-f (elt q 1)) (fmt-f (elt q 2)) (fmt-f (elt q 3)))))
      (format strm " pos=\"0 0 0\""))
    (format strm ">~%")
    ;; inertial
    ;;
    ;; 質量が実質ゼロ(URDFで単なるセンサー・カメラ等の取り付け基準点
    ;; として質量・慣性テンソルを一切指定していないリンク)の場合、
    ;; fullinertiaを全部0のまま書くとMuJoCoが起動時に"inertia must have
    ;; positive eigenvalues"で拒否する(実機確認済み: RHP9の
    ;; head_left_camera等)。この場合は<inertial>タグ自体を省略し、
    ;; MuJoCoコンパイラにgeom形状から自動算出(既定密度)させる。
    (let ((c (mm2m-vec (link . acentroid))) (i (link . inertia-tensor))
          (mass-kg (g2kg (send link :weight))))
      (when (> mass-kg 1e-9)
        (format strm "~A  <inertial pos=\"~A ~A ~A\" mass=\"~A\"~%"
                pad (fmt-f (elt c 0)) (fmt-f (elt c 1)) (fmt-f (elt c 2)) (fmt-f mass-kg))
        (format strm "~A    fullinertia=\"~A ~A ~A ~A ~A ~A\"/>~%"
                pad (fmt-e (gmm2-2-kgm2 (aref i 0 0))) (fmt-e (gmm2-2-kgm2 (aref i 1 1))) (fmt-e (gmm2-2-kgm2 (aref i 2 2)))
                (fmt-e (gmm2-2-kgm2 (aref i 0 1))) (fmt-e (gmm2-2-kgm2 (aref i 0 2))) (fmt-e (gmm2-2-kgm2 (aref i 1 2))))))
    ;; joint
    ;;
    ;; URDFのtype="fixed"な関節は、eus2native-collada.lの枠組みでは
    ;; rotational-jointとして表現され、上限・下限ともURDF側の既定値
    ;; (limit要素無し)である0になる。これをそのままMuJoCoの
    ;; limited="true" range="0 0"として書くと、MuJoCoがrange[0]<
    ;; range[1]を要求するため起動時に拒否される(実機確認済み: RHP9の
    ;; head_left_camera_joint等、センサー取り付け用のfixed関節)。
    ;; 上限=下限(可動域が実質無い)の場合は、そもそも動かせない関節と
    ;; いうことなので<joint>タグ自体を省略し、親bodyに剛結合(MuJoCoの
    ;; 既定動作)させる。
    (if (and incoming-joint
             (> (- (send incoming-joint :max-angle) (send incoming-joint :min-angle)) 1e-6))
        (let ((rotationalp (derivedp incoming-joint rotational-joint)))
         (if *mjcf-train-style*
          (format strm "~A  <joint name=\"~A\" pos=\"0 0 0\" axis=\"~A ~A ~A\" type=\"~A\" range=\"~A ~A\"/>~%"
                  pad (eus-name-string incoming-joint)
                  (fmt-f (elt (incoming-joint . axis) 0)) (fmt-f (elt (incoming-joint . axis) 1)) (fmt-f (elt (incoming-joint . axis) 2))
                  (mjcf-joint-type incoming-joint)
                  (fmt-f (if rotationalp (deg2rad (send incoming-joint :min-angle)) (mm2m (send incoming-joint :min-angle))))
                  (fmt-f (if rotationalp (deg2rad (send incoming-joint :max-angle)) (mm2m (send incoming-joint :max-angle)))))
          (progn
          (format strm "~A  <joint name=\"~A\" type=\"~A\" pos=\"0 0 0\" axis=\"~A ~A ~A\"~%"
                  pad (eus-name-string incoming-joint) (mjcf-joint-type incoming-joint)
                  (fmt-f (elt (incoming-joint . axis) 0)) (fmt-f (elt (incoming-joint . axis) 1)) (fmt-f (elt (incoming-joint . axis) 2)))
          (format strm "~A    limited=\"true\" range=\"~A ~A\" damping=\"0.2\"/>~%"
                  pad
                  (fmt-f (if rotationalp (deg2rad (send incoming-joint :min-angle)) (mm2m (send incoming-joint :min-angle))))
                  (fmt-f (if rotationalp (deg2rad (send incoming-joint :max-angle)) (mm2m (send incoming-joint :max-angle))))))))
      (unless incoming-joint
        (if *mjcf-train-style* (format strm "~A  <freejoint name=\"floating_base\"/>~%" pad)
          (format strm "~A  <freejoint/>~%" pad))))
    ;; geom(メッシュ)
    ;; link-material-rgba: eus2urdf.lで定義(:material diffuse色を読む
    ;; だけの汎用ヘルパーなので、URDF/MJCFどちら向けでも共用する)。
    (let ((rgba (link-material-rgba link)))
     (if *mjcf-train-style*
      (let ((c (if rgba (format nil "~A ~A ~A ~A" (fmt-f (elt rgba 0)) (fmt-f (elt rgba 1)) (fmt-f (elt rgba 2)) (fmt-f (elt rgba 3)))
                 "0.7 0.7 0.7 1")))
        (format strm "~A  <geom name=\"~A_visual0\" type=\"mesh\" mesh=\"~A_mesh\" group=\"2\" contype=\"0\" conaffinity=\"0\" rgba=\"~A\"/>~%"
                pad lname lname c)
        (let ((n (or (cdr (assoc lname *mjcf-collision-count* :test #'string=)) 0)))
          (if (> n 0)
              (dotimes (k n)
                (format strm "~A  <geom name=\"~A_collision~A\" type=\"mesh\" mesh=\"~A_c~A_mesh\" group=\"3\" rgba=\"0.4 0.4 0.4 1\"/>~%"
                        pad lname k lname k))
            (format strm "~A  <geom name=\"~A_collision0\" type=\"mesh\" mesh=\"~A_mesh\" group=\"3\" rgba=\"0.4 0.4 0.4 1\"/>~%"
                    pad lname lname))))
      (if rgba
          (format strm "~A  <geom type=\"mesh\" mesh=\"~A_mesh\" rgba=\"~A ~A ~A ~A\"/>~%"
                  pad lname (fmt-f (elt rgba 0)) (fmt-f (elt rgba 1)) (fmt-f (elt rgba 2)) (fmt-f (elt rgba 3)))
        (format strm "~A  <geom type=\"mesh\" mesh=\"~A_mesh\"/>~%" pad lname))))
    ;; 子リンク(再帰)
    (dolist (j (cdr (assoc lname children-alist :test #'string=)))
      (dump-mjcf-body strm (send j :child-link) j children-alist (+ indent 2) mesh-relpath))
    (format strm "~A</body>~%" pad)))

;; ---- メイン ----

(defun native-robot-to-mujoco-file
    (name-str &key (robot nil) (outfile nil) (mesh-dir nil) (train nil))
  ;; train: t で walking-kxr-rl の学習用 MJCF (*mjcf-train-style* の説明を参照) を書く。
  ;;   メッシュは outfile と同じディレクトリの assets/ (mesh-dir を与えればそこ)。
  ;;   リンク名はジョイントと同じ名前のまま (リンクに "_2" を付けない)。
  (let ((*mjcf-train-style* train) (*eus-name-string-by-kind* train))
    (native-robot-to-mujoco-file-1 name-str robot outfile mesh-dir)))

(defun native-robot-to-mujoco-file-1 (name-str robot outfile mesh-dir)
  (reset-eus-name-string-table)
  (unless robot
    (setq robot (make-kxr-robot name-str :model nil :viewer nil :ri nil)))
  (when (find-method robot :neutral) (send robot :neutral))
  (unless outfile
    ;; "eusmjcf"は今回のネイティブ生成専用の出力先。既存の"mjcfs"
    ;; (eus2mjcf.l由来)とは別ディレクトリにする。
    (rcb4eus-mkdir "eusmjcf")
    (setq outfile (rcb4eus-file (format nil "eusmjcf/~A.xml" name-str))))
  (when (and *mjcf-train-style* (null mesh-dir))
    (setq mesh-dir (format nil "~A/assets" (mjcf-path-dirname outfile)))
    (unix:mkdir mesh-dir))
  (unless mesh-dir
    (rcb4eus-mkdir "eusmjcf/meshes")
    (rcb4eus-mkdir (format nil "eusmjcf/meshes/~A" name-str))
    (setq mesh-dir (rcb4eus-file (format nil "eusmjcf/meshes/~A" name-str))))
  (let* ((links (send robot :links))
         (joints (send robot :joint-list))
         (root-link (car links))
         (children-alist (mjcf-children-alist joints)))
    (dolist (l links) (dump-link-mesh-stl l mesh-dir))
    (setq *mjcf-collision-count*
          (if *mjcf-train-style*
              (mapcar #'(lambda (l) (cons (eus-name-string l) (dump-link-collision-stls l mesh-dir))) links)))
    (with-open-file (strm outfile :direction :output :if-exists :supersede)
     (if *mjcf-train-style*
      (progn
       (format strm "<mujoco model=\"~A\">~%" name-str)
       (format strm "  <!-- auto-generated by eus2mujoco.l (training style) from a native robot-model. -->~%")
       (format strm "  <!-- do not edit by hand; regenerate with (native-robot-to-mujoco-file ~S :train t) -->~%" name-str)
       (format strm "  <compiler angle=\"radian\" autolimits=\"true\" meshdir=\"assets\" balanceinertia=\"true\"/>~%")
       (format strm "  <option gravity=\"0 0 -9.81\"/>~%")
       (format strm "  <default>~%    <geom contype=\"2\" conaffinity=\"1\"/>~%  </default>~%")
       (format strm "  <asset>~%")
       (dolist (l links)
         (format strm "    <mesh name=\"~A_mesh\" file=\"~A.stl\"/>~%" (eus-name-string l) (eus-name-string l))
         (dotimes (k (or (cdr (assoc (eus-name-string l) *mjcf-collision-count* :test #'string=)) 0))
           (format strm "    <mesh name=\"~A_c~A_mesh\" file=\"~A_c~A.stl\"/>~%" (eus-name-string l) k (eus-name-string l) k)))
       (format strm "  </asset>~%")
       (format strm "  <worldbody>~%")
       (dump-mjcf-body strm root-link nil children-alist 4 "assets")
       (format strm "  </worldbody>~%")
       (format strm "</mujoco>~%"))
     (progn
      (format strm "<mujoco model=\"~A\">~%" name-str)
      (format strm "  <!-- auto-generated by eus2mujoco.l from a native robot-model. -->~%")
      (format strm "  <!-- do not edit by hand; regenerate with (native-robot-to-mujoco-file ~S) -->~%" name-str)
      ;; balanceinertia="true": 変換元(URDF等)の慣性テンソルが、CAD由来
      ;; の誤差等でわずかに物理的な妥当性(三角不等式 A+B>=C)を満たさない
      ;; ことがある(実機確認済み: RHP9のL_ELBOW_P_LINK、ixx=0.006/
      ;; iyy=izz=0.003/iyz=0.001という実データで発生)。値自体は変換元の
      ;; 転記ミスではなく、MuJoCoが要求するほど正確な精度で算出されて
      ;; いないだけなので、MuJoCo側の自動補正に任せる。
      (format strm "  <compiler angle=\"radian\" balanceinertia=\"true\"/>~%")
      (format strm "  <default>~%")
      (format strm "    <joint frictionloss=\"0.2\" armature=\"0.011\"/>~%")
      (format strm "    <geom rgba=\"0.7 0.7 0.7 1\"/>~%")
      (format strm "  </default>~%")
      (format strm "  <asset>~%")
      (dolist (l links)
        (format strm "    <mesh name=\"~A_mesh\" file=\"meshes/~A/~A.stl\"/>~%"
                (eus-name-string l) name-str (eus-name-string l)))
      (format strm "  </asset>~%")
      (format strm "  <worldbody>~%")
      (dump-mjcf-body strm root-link nil children-alist 4 (format nil "meshes/~A" name-str))
      (format strm "  </worldbody>~%")
      (format strm "</mujoco>~%"))))
    (format t ";; native-robot-to-mujoco-file: wrote ~A (~A links, ~A joints)~%"
            outfile (length links) (length joints))
    outfile))
