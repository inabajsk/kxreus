;;; kxr-terrain-robot.l : 機種ごとの脚の長さから学習の地形の大きさを決め、その地形の上にロボットを立たせる（2026-12-28）
;;;
;;;   (load "kxr-terrain-robot.l")
;;;   (kxr-terrain-robot "kxrl2s" :stairs-up :difficulty 0.8)   ;; 地形を作り、立ち姿勢のロボットを中央に立たせて objects に出す
;;;   (kxr-terrain-robot *robot* :rough :name "kxrl6")           ;; 読み込んであるロボットで (name は学習側の名前)
;;;   (kxr-terrain-robot-scale "kxrl4t")                         ;; 地形の大きさだけ (plist)。:env に学習用の環境変数
;;;   (kxr-terrain-robot-stand *robot* *kxr-terrain-objects*)    ;; 今の地形の上に立たせ直す
;;;
;;; 脚の長さ L: walking-kxr-rl/robot/mjcf/<name>/home.json の立ち姿勢 (joint_pos, base_quat) で、地面につく脚
;;;   (support_limbs) の付け根の関節の、足裏からの高さの平均。脚の付け根の高さは、乗り越えられる段の高さや
;;;   一歩の長さを決めるいちばん大きな寸法なので、地形の高さ・幅はこれに比例させる。
;;; 足の長さ F: 同じ姿勢で、足のリンクのいちばん低い面 (足裏) の前後の長さ (点で接する多脚は小さい)。
;;;
;;; 係数は、これまで手で決めた kxrl2s 系の地形 (kxr-terrain.l の :l2s、ts_any.sh) を kxrl2s の L で割ったもの:
;;;   段の高さ = 0.16 L 、 凹凸 = 0.05 L 、 波 = 0.07 L 、 中央の平らな所 = 1.4 L 、 タイル = 4.5 L
;;;   踏み面 = max(1.2 F, 0.55 L)  (足裏が乗る長さ。二足の kxrl2s で 12 cm)
;;;   高さマップの格子 = 0.18 L を 1 cm 単位に丸めて 2〜5 cm (全身が当たる kxrl2s で 4 cm: MuJoCo の接触 50 個の上限)
;;;   坂の勾配は大きさに依らないので 0.33 のまま。
;;; 値は *kxr-terrain-robot-coefs* で変えられる。kxr-terrain-robot-scale の :env は train.py に付ける
;;; KXR_TERRAIN_* (今の terrain.py はタイル 1 m・平らな所 0.3 m が固定なので、それ以外の値だけ)。
;;;
;;; 立たせ方: 立ち姿勢のロボットを、胴を地形の中央 (pos) の上に置き、ロボットのすべての頂点のうち
;;;   地形にいちばん食い込む点がちょうど地面に触れる高さまで下ろす。凹凸や坂でも、どこも地面に埋まらず、
;;;   どこかが地面に触れて立つ (MuJoCo で学習を始めるときの、home.json の base_height で床に置くのと同じ考え方)。

(load (format nil "~A/kxreus/kxr-train-model.l" (unix:getenv "HOME")))
(require :kxr-terrain (format nil "~A/kxreus/kxr-terrain.l" (unix:getenv "HOME")))
(provide :kxr-terrain-robot)

(defvar *kxr-terrain-robot* nil "kxr-terrain-robot で出したロボット")
(defvar *kxr-terrain-robot-coefs*
  '(:stair 0.16 :noise 0.05 :wave 0.07 :platform 1.4 :tile 4.5 :tread-foot 1.2 :tread-leg 0.55
    :hs 0.18 :hs-min 0.02 :hs-max 0.05 :slope 0.33))

(defun kxr-terrain-robot-coef (k) (cadr (member k *kxr-terrain-robot-coefs*)))

(defun kxr-terrain-robot-train-name (robot-name)
  "モデルの名前 (kxrl4t-c など) から学習側の名前 (kxrl4t)"
  (or (car (find robot-name *kxr-train-models* :key #'cadr :test #'equal)) robot-name))

(defun kxr-terrain-robot-make (name)
  "学習側の名前 name のロボットを作る (学習のモデルと同じ、部品の body から)"
  (let ((from (or (cadr (assoc name *kxr-train-models* :test #'equal))
                  (cadr (assoc (cadr (assoc name *kxr-train-stances* :test #'equal)) *kxr-train-models* :test #'equal))
                  name)))
    (make-kxr-robot from :model nil :viewer nil :ri nil)))

(defun kxr-terrain-robot-home (name)
  (let ((f (format nil "~A/walking-kxr-rl/robot/mjcf/~A/home.json" *kxr-train-kxreus-dir* name)))
    (unless (probe-file f) (error "kxr-terrain-robot: no ~A" f))
    (kxr-json-read-file f)))

(defun kxr-terrain-robot-pose (robot home)
  "home.json の関節角にして、胴 (ルートリンク) を原点・base_quat の向きに置く"
  (let* ((q (mapcar #'kxr-json-number (cdr (kxr-json-get home "base_quat"))))
         (rot (quaternion2matrix (float-vector (elt q 0) (elt q 1) (elt q 2) (elt q 3)))))
    (when (find-method robot :neutral) (send robot :neutral))
    (dolist (kv (cdr (kxr-json-get home "joint_pos")))
      (let ((j (find (car kv) (send robot :joint-list)
                     :key #'(lambda (x) (string-downcase (string (send x :name)))) :test #'string=)))
        (when j
          (send j :joint-angle (if (derivedp j rotational-joint) (rad2deg (kxr-json-number (cdr kv)))
                                 (* 1000 (kxr-json-number (cdr kv))))))))
    (kxr-terrain-robot-place robot (make-coords :rot rot))
    robot))

(defun kxr-terrain-robot-place (robot cds)
  "ルートリンクが cds に来るようにロボット全体を動かす"
  (let* ((root (car (send robot :links)))
         (rel (send (send robot :worldcoords) :transformation (send root :worldcoords))))
    (send robot :newcoords (send (send cds :copy-worldcoords) :transform (send rel :inverse-transformation)))
    (send robot :worldcoords)
    robot))

(defun kxr-terrain-robot-vertices (robot &optional links)
  "ロボット (または links) の当たり判定のメッシュの頂点 (ワールド座標、mm)"
  (let (vs)
    (dolist (l (or links (send robot :links)))
      (let ((c (send l :worldcoords)))
        (dolist (f (link-local-faces l))
          (dolist (v (send f :vertices)) (push (send c :transform-vector v) vs)))))
    vs))

(defun kxr-terrain-robot-support (home)
  (mapcar #'(lambda (s) (string s))
          (cdr (or (kxr-json-get home "support_limbs") (kxr-json-get home "expected_support")))))

(defun kxr-terrain-robot-measure (robot home)
  "立ち姿勢での脚の長さ L と足の長さ F (m)。(L F (各脚の L ...))"
  (kxr-terrain-robot-pose robot home)
  (let* ((zmin (apply #'min (mapcar #'(lambda (v) (elt v 2)) (kxr-terrain-robot-vertices robot))))
         (ls nil) (fs nil))
    (dolist (limb (kxr-terrain-robot-support home))
      (let* ((links (kxr-train-limb-links robot limb))
             (hip (send (car links) :worldpos))
             (foot (car (last links)))
             (vs (kxr-terrain-robot-vertices robot (list foot)))
             (fz (apply #'min (mapcar #'(lambda (v) (elt v 2)) vs)))
             (sole (remove-if-not #'(lambda (v) (< (elt v 2) (+ fz 1.0))) vs))
             (xs (mapcar #'(lambda (v) (elt v 0)) sole)))
        (push (* 0.001 (- (elt hip 2) zmin)) ls)
        (push (* 0.001 (- (apply #'max xs) (apply #'min xs))) fs)))
    (list (/ (apply #'+ ls) (length ls)) (apply #'max fs) (reverse ls))))

(defun kxr-terrain-robot-round (x step) (* step (round (/ x step))))
(defun kxr-terrain-robot-f (x &optional (d 3)) (string-trim " " (format nil (format nil "~~12,~Af" d) x)))

(defun kxr-terrain-robot-scale (robot-or-name &key name (verbose t))
  "機種の脚の長さから地形の大きさを決める。plist (:name :leg :foot :tile :platform :slope :stair :tread :noise :wave :hs :env)。
長さは m (kxr-terrain のキーと同じ単位)"
  (let* ((robot (if (stringp robot-or-name) (kxr-terrain-robot-make robot-or-name) robot-or-name))
         (name (or name (if (stringp robot-or-name) robot-or-name
                          (kxr-terrain-robot-train-name (string-downcase (string (send robot :name)))))))
         (home (kxr-terrain-robot-home name))
         (m (kxr-terrain-robot-measure robot home))
         (l (car m)) (f (cadr m)) (c #'kxr-terrain-robot-coef)
         (r #'kxr-terrain-robot-round)
         (stair (funcall r (* (funcall c :stair) l) 0.001))
         (tread (funcall r (max (* (funcall c :tread-foot) f) (* (funcall c :tread-leg) l)) 0.005))
         (noise (funcall r (* (funcall c :noise) l) 0.001))
         (wave (funcall r (* (funcall c :wave) l) 0.001))
         (hs (max (funcall c :hs-min) (min (funcall c :hs-max) (funcall r (* (funcall c :hs) l) 0.01))))
         (tile (max 0.5 (funcall r (* (funcall c :tile) l) 0.1)))
         (platform (funcall r (* (funcall c :platform) l) 0.01))
         (slope (funcall c :slope))
         (ff #'kxr-terrain-robot-f)
         (env (format nil "KXR_TERRAIN_SLOPE=~A KXR_TERRAIN_STAIR=~A KXR_TERRAIN_TREAD=~A KXR_TERRAIN_ROUGH=~A KXR_TERRAIN_WAVE=~A KXR_TERRAIN_HS=~A"
                      (funcall ff slope 2) (funcall ff stair) (funcall ff tread) (funcall ff noise) (funcall ff wave) (funcall ff hs 2)))
         (p (list :name name :leg l :foot f :tile tile :platform platform :slope slope
                  :stair stair :tread tread :noise noise :wave wave :hs hs :env env)))
    (when verbose
      (format t ";; kxr-terrain-robot-scale ~A: leg ~A m ~A, foot ~A m -> tile ~A platform ~A stair ~A tread ~A rough ~A wave ~A hs ~A~%"
              name (funcall ff l) (mapcar #'(lambda (x) (funcall ff x)) (caddr m)) (funcall ff f)
              (funcall ff tile 1) (funcall ff platform 2) (funcall ff stair) (funcall ff tread) (funcall ff noise) (funcall ff wave) (funcall ff hs 2)))
    p))

;; ---------------------------------------------------------------------
;; 地形の高さ (地形の body から。上向きの面のうち (x, y) の真上から見て最初に当たる高さ)
;; ---------------------------------------------------------------------
(defun kxr-terrain-robot-height-fn (bodies)
  "地形の高さを引くための表 (cell . hash)。kxr-terrain-robot-height で引く。上向きの面を格子に分けておく
 (EusLisp の lambda は作った関数の外では使えないので、関数ではなく表を返す)"
  (let* ((cell 20.0) (tab (make-hash-table :test #'equal)))
    (dolist (b bodies)
      (dolist (f (send b :faces))
        (when (> (elt (send f :normal) 2) 0.05)
          (let* ((vs (send f :vertices))
                 (x0 (floor (/ (apply #'min (mapcar #'(lambda (v) (elt v 0)) vs)) cell)))
                 (x1 (floor (/ (apply #'max (mapcar #'(lambda (v) (elt v 0)) vs)) cell)))
                 (y0 (floor (/ (apply #'min (mapcar #'(lambda (v) (elt v 1)) vs)) cell)))
                 (y1 (floor (/ (apply #'max (mapcar #'(lambda (v) (elt v 1)) vs)) cell))))
            (do ((i x0 (1+ i))) ((> i x1))
              (do ((j y0 (1+ j))) ((> j y1))
                (push f (gethash (list i j) tab))))))))
    (cons cell tab)))

(defun kxr-terrain-robot-height (hf x y)
  "表 hf (kxr-terrain-robot-height-fn) から (x, y) の地形の高さ (mm)。地形の外は nil"
  (let ((cell (car hf)) (tab (cdr hf)) zmax)
          (dolist (f (gethash (list (floor (/ x cell)) (floor (/ y cell))) tab))
            ;; 面の平面と鉛直線の交点
            (let* ((n (send f :normal)) (p0 (car (send f :vertices)))
                   (z (+ (elt p0 2) (/ (+ (* (elt n 0) (- (elt p0 0) x)) (* (elt n 1) (- (elt p0 1) y))) (elt n 2))))
                   (q (float-vector x y z)))
              (when (and (not (eq (send f :insidep q) :outside)) (or (null zmax) (> z zmax)))
                (setq zmax z))))
          zmax))

(defun kxr-terrain-robot-stand (robot terrain &key (pos #f(0 0 0)) (yaw 0) home (name nil) (margin 0.0))
  "立ち姿勢 (home.json) のロボットの胴を地形 terrain (body のリスト) の pos (mm) の上に置き、
どこも地面に埋まらず、いちばん食い込む点がちょうど地面に触れる高さまで下ろす。胴の高さ (mm) を返す"
  (let* ((name (or name (kxr-terrain-robot-train-name (string-downcase (string (send robot :name))))))
         (home (or home (kxr-terrain-robot-home name)))
         (hfn (kxr-terrain-robot-height-fn terrain))
         (vs nil) (lift -1e20) (zmin 1e20))
    (kxr-terrain-robot-pose robot home)
    ;; 胴を (pos の x y, 0) に、yaw だけ回して置く
    (let ((root (send (car (send robot :links)) :copy-worldcoords)))
      (kxr-terrain-robot-place robot (send (make-coords :pos (float-vector (elt pos 0) (elt pos 1) 0) :rpy (list (deg2rad yaw) 0 0))
                                           :transform (make-coords :rot (send root :worldrot)))))
    (setq vs (kxr-terrain-robot-vertices robot))
    (dolist (v vs) (setq zmin (min zmin (elt v 2))))
    ;; 低いところの点だけ調べる (地形の起伏 + 余裕の範囲)
    (let* ((relief (let ((zs (mapcar #'(lambda (b) (elt (send (send b :box) :maxpoint) 2)) terrain))
                         (z0 (mapcar #'(lambda (b) (elt (send (send b :box) :minpoint) 2)) terrain)))
                     (- (apply #'max zs) (apply #'min z0)))))
      (dolist (v vs)
        (when (< (elt v 2) (+ zmin relief 5.0))
          (let ((h (kxr-terrain-robot-height hfn (elt v 0) (elt v 1))))
            (when h (setq lift (max lift (- h (elt v 2)))))))))
    (when (< lift -1e19) (error "kxr-terrain-robot-stand: robot is not over the terrain"))
    (send robot :translate (float-vector 0 0 (+ lift margin)) :world)
    (send robot :worldcoords)
    (let ((z (elt (send (car (send robot :links)) :worldpos) 2)))
      (format t ";; kxr-terrain-robot-stand ~A: torso at z = ~A mm (on flat ground: ~A mm)~%"
              name (kxr-terrain-robot-f z 1) (kxr-terrain-robot-f (* 1000 (kxr-json-number (kxr-json-get home "base_height"))) 1))
      z)))

;; ---------------------------------------------------------------------
(defun kxr-terrain-robot (robot-or-name type &key (difficulty 0.8) name (pos #f(0 0 0)) (at #f(0 0 0)) (yaw 0) (show t)
                                        (preset :l2s) scale)
  "機種に合わせた大きさの地形 type を作り、立ち姿勢のロボットをその中央に立たせる。
pos は地形ごと動かす量、at は地形の中央からずらしてロボットを立たせる位置 (mm、坂や段の途中に立たせるとき)。
(robot terrain-bodies scale-plist) を返す。show なら irtviewer に出す (*robot* と *kxr-terrain-objects* も置き換える)。
:rough は学習のデータ (preset の高さ) を、脚の長さに合わせて高さだけ拡大縮小して使う。"
  (let* ((robot (if (stringp robot-or-name) (kxr-terrain-robot-make robot-or-name) robot-or-name))
         (name (or name (if (stringp robot-or-name) robot-or-name
                          (kxr-terrain-robot-train-name (string-downcase (string (send robot :name)))))))
         (sc (or scale (kxr-terrain-robot-scale robot :name name)))
         (g #'(lambda (k) (cadr (member k sc))))
         (terrain (kxr-terrain type :difficulty difficulty :preset preset
                               :tile (funcall g :tile) :platform (funcall g :platform) :slope (funcall g :slope)
                               :stair (funcall g :stair) :tread (funcall g :tread) :noise (funcall g :noise)
                               :wave (funcall g :wave) :hs (funcall g :hs) :rough-scale
                               (/ (funcall g :noise) (kxr-terrain-param preset :noise)))))
    (dolist (b terrain) (send b :translate pos :world) (send b :worldcoords))
    (kxr-terrain-robot-stand robot terrain :pos (v+ pos at) :yaw yaw :name name)
    (when show
      (unless (and (boundp '*irtviewer*) *irtviewer*) (make-irtviewer))
      (let ((objs (remove-if #'(lambda (o) (or (member o *kxr-terrain-objects*) (eq o robot) (eq o *kxr-terrain-robot*)))
                             (send *irtviewer* :objects))))
        (setq *kxr-terrain-objects* terrain *kxr-terrain-robot* robot)
        (setq *robot* robot)
        (objects (append objs (list robot) terrain))
        (send *irtviewer* :look-all)))
    (list robot terrain sc)))
