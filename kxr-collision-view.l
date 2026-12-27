;;; kxr-collision-view.l : irtviewer で、ロボットの当たり判定の形（凸包）を表示する
;;;
;;;   (load "kxr-collision-view.l")
;;;   (kxr-collision-view :link)    ; リンクごとの凸包（MuJoCo の前の学習用モデル: リンク全体を 1 つの凸包）
;;;   (kxr-collision-view :part)    ; 部品ごとの凸包（今の学習用モデル, eus2mujoco.l の *mjcf-collision-per-body*）
;;;   (kxr-collision-view :visual)  ; ふつうの表示に戻す
;;;   (kxr-collision-view :link+)   ; 見た目に重ねて半透明の凸包（:part+ も）
;;;
;;; 表示中のロボット（(objects) の中の robot-model。bvh のモデルは除く）すべてに効く。
;;; 凸包はリンクに付けるので、マウスで視点を変えても、angle-vector を変えても、bvh-demo.l の
;;; (animate) で動かしても、その形のまま動く。(objects ...) を呼び直しても（bvh2eus など）モードは残る。
;;; 凸包は最初に表示するときにロボットごとに 1 回だけ計算する（kxrl2s で数秒）。
;;;
;;; 部品は EusLisp の body。make-kxr-robot のふつうの読み込み（:model :auto）はリンクごとに 1 つの
;;; collada-body（部品をまとめた 1 つのメッシュ）なので、そのときは同じロボットを部品から作り直して
;;; （kxr-create-robot :model nil。viewer も *robot* も変えない）その body を使う。
;;; 凸包はこのファイルの quickhull-3d（qhull と同じ考え方の Quickhull。体積は qhull と一致）で計算する。部品の頂点は
;;; eus2urdf.l / eus2mujoco.l の当たり判定と同じく EusLisp の body の頂点で、リンク座標の mm。
;;; 外接箱の対角が *kxr-cv-min-size* mm より小さい部品（ねじ・LED など）は部品ごとの凸包に入れない。

(provide :kxr-collision-view)

;;;
;;; 2026.12.27 quickhull-3d: 失敗しない 3 次元の凸包（qhull と同じ考え方）
;;;
;;; jskeus の convex-hull-3d（eus/lisp/geo/primt.l, gift-wrapping）は、サーボや金具の body のように同じ平面に
;;; 4 点以上が乗る形や、重なった点があると止まる。qhull のやり方に合わせて、次の 4 点を変えた。
;;;  1. 作り方: Quickhull（いちばん外の点を 1 つずつ足して、その点から見える面を取り去り、境目の辺と
;;;     その点で新しい面を張る）。面を 1 枚ずつ広げる gift-wrapping と違い、同じ辺を 2 度たどることがない。
;;;  2. 同じ平面に乗る点: 固定のしきい値ではなく、座標の大きさから丸め誤差の幅 tol を見積もり、面から
;;;     tol 以内の点は「その面の上」とみなす（外に出ていない点は足さない）。最後に、同じ平面に乗る
;;;     となりあう三角形を 1 枚の多角形の面にまとめる。
;;;  3. 重なった点・内側の点: エラーにせず黙って除く（どの面からも tol より外に出ていない点は使わない）。
;;;  4. それでも作れないとき（点が全部ほぼ同じ平面・直線に乗るなど）: 点を tol の数十倍ずつ乱数でずらして
;;;     やり直す（qhull の QJ と同じ）。:joggle nil なら nil を返す。
;;;
;;;   (quickhull-3d points)                 ; body（convex-hull-3d と同じく、面は多角形）
;;;   (quickhull-3d points :result :triangles) ; ((p0 p1 p2) ...) 外向きの三角形の列
;;;
(defun qh3-plane (pa pb pc)
  "pa pb pc を通る面の (法線 . 原点からの距離)。三角形がつぶれていれば nil"
  (let* ((n (v* (v- pb pa) (v- pc pa))) (l (norm n)))
    (if (< l 1.0e-300) nil
      (let ((u (scale (/ 1.0 l) n))) (cons u (v. u pa))))))

(defun qh3-dist (face p)
  "面 face から点 p までの符号つき距離（外が正）"
  (- (v. (car (elt face 3)) p) (cdr (elt face 3))))

(defun quickhull-3d-1 (pts tol)
  "pts（float-vector の vector）の凸包の三角形を ((i j k) ...) の番号で返す。作れなければ :fail を throw"
  (let* ((n (length pts)) (ekey #'(lambda (a b) (+ (* a n) b)))
         (edges (make-hash-table :test #'eq :size (* 8 n)))
         i0 i1 i2 i3 (best -1.0) faces stack)
    ;; ---- はじめの四面体: x,y,z の最大・最小の点から、いちばん離れた 2 点 → その直線からいちばん遠い点
    ;;      → その平面からいちばん遠い点
    (let (ext)
      (dotimes (k 3)
        (let ((mn 0) (mx 0))
          (dotimes (i n)
            (if (< (elt (elt pts i) k) (elt (elt pts mn) k)) (setq mn i))
            (if (> (elt (elt pts i) k) (elt (elt pts mx) k)) (setq mx i)))
          (push mn ext) (push mx ext)))
      (dolist (a ext) (dolist (b ext)
        (let ((d (distance (elt pts a) (elt pts b)))) (when (> d best) (setq best d i0 a i1 b))))))
    (when (<= best tol) (throw :qh3-fail :fail))
    (setq best -1.0)
    (let ((u (normalize-vector (v- (elt pts i1) (elt pts i0)))))
      (dotimes (i n)
        (let* ((w (v- (elt pts i) (elt pts i0))) (d (norm (v- w (scale (v. w u) u)))))
          (when (> d best) (setq best d i2 i)))))
    (when (<= best tol) (throw :qh3-fail :fail))
    (setq best -1.0)
    (let ((pl (qh3-plane (elt pts i0) (elt pts i1) (elt pts i2))))
      (dotimes (i n)
        (let ((d (abs (- (v. (car pl) (elt pts i)) (cdr pl))))) (when (> d best) (setq best d i3 i)))))
    (when (<= best tol) (throw :qh3-fail :fail))
    ;; face = #(a b c 平面 外の点の列 生きているか)。a b c は外から見て左回り
    (labels ((make-f (a b c)
               (let ((pl (qh3-plane (elt pts a) (elt pts b) (elt pts c))))
                 (unless pl (throw :qh3-fail :fail))
                 (let ((f (vector a b c pl nil t)))
                   (setf (gethash (funcall ekey a b) edges) f
                         (gethash (funcall ekey b c) edges) f
                         (gethash (funcall ekey c a) edges) f)
                   (push f faces)
                   f)))
             (kill-f (f)
               (setf (elt f 5) nil)
               (let ((a (elt f 0)) (b (elt f 1)) (c (elt f 2)))
                 (dolist (k (list (funcall ekey a b) (funcall ekey b c) (funcall ekey c a)))
                   (if (eq (gethash k edges) f) (remhash k edges)))))
             (assign (pidx newfaces)
               ;; 点を、いちばん外に出ている面の「外の点」に入れる。どの面からも tol より外でなければ捨てる
               (dolist (i pidx)
                 (let (bf (bd tol))
                   (dolist (f newfaces)
                     (let ((d (qh3-dist f (elt pts i)))) (when (> d bd) (setq bd d bf f))))
                   (when bf (push i (elt bf 4)))))
               (dolist (f newfaces) (if (elt f 4) (push f stack)))))
      ;; 四面体の 4 面を外向きに
      (let* ((pl (qh3-plane (elt pts i0) (elt pts i1) (elt pts i2)))
             (up (> (- (v. (car pl) (elt pts i3)) (cdr pl)) 0))
             (fs (if up
                     (list (make-f i0 i2 i1) (make-f i0 i1 i3) (make-f i1 i2 i3) (make-f i2 i0 i3))
                   (list (make-f i0 i1 i2) (make-f i0 i3 i1) (make-f i1 i3 i2) (make-f i2 i3 i0))))
             rest)
        (dotimes (i n) (unless (member i (list i0 i1 i2 i3)) (push i rest)))
        (assign rest fs))
      ;; ---- 1 点ずつ足す
      (while stack
        (let ((f (pop stack)))
          (when (and (elt f 5) (elt f 4))
            (let* ((p (let (bp (bd -1.0))
                        (dolist (i (elt f 4)) (let ((d (qh3-dist f (elt pts i)))) (when (> d bd) (setq bd d bp i))))
                        bp))
                   (pp (elt pts p)) visible horizon orphans
                   (vis (make-hash-table :test #'eq)))   ; 面 → :yes / :no（一度だけ判定する）
              ;; p から見える面（p が tol より外に出ている面）を、となりをたどって集める。
              ;; 見える面の辺で、となりが見えない面なら境目の辺（同じ見えない面に 2 辺で接することもある）
              (setf (gethash f vis) :yes)
              (let ((q (list f)))
                (while q
                  (let ((g (pop q)))
                    (push g visible)
                    (dolist (e (list (cons (elt g 0) (elt g 1)) (cons (elt g 1) (elt g 2)) (cons (elt g 2) (elt g 0))))
                      (let ((h (gethash (funcall ekey (cdr e) (car e)) edges)) st)
                        (unless h (throw :qh3-fail :fail))
                        (setq st (gethash h vis))
                        (unless st
                          (setq st (if (> (qh3-dist h pp) tol) :yes :no))
                          (setf (gethash h vis) st)
                          (if (eq st :yes) (push h q)))
                        (if (eq st :no) (push e horizon)))))))
              ;; 境目の辺は visible 側の向き a->b。それぞれ (a b p) の面になる。境目が 1 周の輪でなければやり直し
              (let ((outs (make-hash-table :test #'eq)) (ins (make-hash-table :test #'eq)))
                (dolist (e horizon)
                  (if (gethash (car e) outs) (throw :qh3-fail :fail))
                  (if (gethash (cdr e) ins) (throw :qh3-fail :fail))
                  (setf (gethash (car e) outs) t (gethash (cdr e) ins) t)))
              (dolist (g visible)
                (dolist (i (elt g 4)) (unless (= i p) (push i orphans)))
                (kill-f g))
              (assign orphans (mapcar #'(lambda (e) (make-f (car e) (cdr e) p)) horizon)))))))
    (mapcan #'(lambda (f) (if (elt f 5) (list (list (elt f 0) (elt f 1) (elt f 2))))) faces)))

(defun qh3-merge-coplanar (pts tris mtol)
  "となりあって同じ平面に乗る三角形をまとめて、外向き左回りの多角形（番号の列）の列にする"
  (let* ((n (length pts)) (m (length tris)) (tv (coerce tris vector))
         (owner (make-hash-table :test #'eq)) (parent (make-array m)) polys)
    (dotimes (k m) (setf (elt parent k) k))
    (labels ((root (k) (if (= (elt parent k) k) k (setf (elt parent k) (root (elt parent k)))))
             (ek (a b) (+ (* a n) b)))
      (dotimes (k m)
        (let ((t3 (elt tv k)))
          (dotimes (j 3) (setf (gethash (ek (elt t3 j) (elt t3 (mod (1+ j) 3))) owner) k))))
      ;; となりの三角形の離れた頂点が、こちらの平面から mtol 以内なら同じ面
      (dotimes (k m)
        (let* ((t3 (elt tv k)) (pl (qh3-plane (elt pts (elt t3 0)) (elt pts (elt t3 1)) (elt pts (elt t3 2)))))
          (when pl
            (dotimes (j 3)
              (let ((o (gethash (ek (elt t3 (mod (1+ j) 3)) (elt t3 j)) owner)))
                (when (and o (/= (root o) (root k)))
                  (let* ((t4 (elt tv o))
                         (far (find-if-not #'(lambda (v) (member v t3)) t4)))
                    (when (and far (< (abs (- (v. (car pl) (elt pts far)) (cdr pl))) mtol))
                      (setf (elt parent (root o)) (root k))))))))))
      ;; まとめた面ごとに、外まわりの辺（となりが別の面の辺）をつないで輪にする
      (let ((groups (make-hash-table :test #'eq)))
        (dotimes (k m) (push k (gethash (root k) groups)))
        (maphash
         #'(lambda (r ks)
             (let ((next (make-hash-table :test #'eq)) start loop)
               (dolist (k ks)
                 (let ((t3 (elt tv k)))
                   (dotimes (j 3)
                     (let* ((a (elt t3 j)) (b (elt t3 (mod (1+ j) 3))) (o (gethash (ek b a) owner)))
                       (unless (and o (= (root o) r))
                         (setf (gethash a next) b) (setq start a))))))
               (let ((v start) (cnt 0))
                 (loop
                  (push v loop) (setq v (gethash v next)) (incf cnt)
                  (when (or (null v) (= v start) (> cnt (* 2 n))) (return))))
               (push (nreverse loop) polys)))
         groups)))
    polys))

(defvar *quickhull-3d-joggled* 0)  ; 最後の quickhull-3d で点をずらしてやり直した回数（0 = ずらさずに作れた）
(defun quickhull-3d (points &key (result :body) (tol nil) (joggle t) (tries 10))
  "points（float-vector の列）の凸包。result が :body なら body（面は多角形）、:triangles なら
外向きの三角形 ((p0 p1 p2) ...)。点が 4 つ未満か、何度ずらしても作れなければ nil。
tol は「面の上」とみなす幅（mm など座標と同じ単位）。nil なら座標の大きさから見積もる。"
  (let* ((pv (coerce points vector)) (n (length pv)) tris
         (maxabs (let ((m 1.0)) (dotimes (i n) (dotimes (k 3) (setq m (max m (abs (elt (elt pv i) k)))))) m))
         (tol (or tol (* 1.0e-10 maxabs))))
    (when (< n 4) (return-from quickhull-3d nil))
    (dotimes (try (if joggle tries 1))
      (unless tris
        (let* ((j (* 50.0 tol (expt 2 try)))
               (qv (if (= try 0) pv
                     (map vector #'(lambda (p) (v+ p (float-vector (- (random (* 2 j)) j) (- (random (* 2 j)) j) (- (random (* 2 j)) j)))) pv)))
               (r (catch :qh3-fail (quickhull-3d-1 qv tol))))
          (unless (eq r :fail) (setq tris r *quickhull-3d-joggled* try)))))
    (cond
     ((null tris) nil)
     ((eq result :triangles)
      (mapcar #'(lambda (t3) (mapcar #'(lambda (i) (elt pv i)) t3)) tris))
     (t
      ;; body: 同じ平面の三角形を多角形の面にまとめ、make-face-from-vertices で辺を共有させる
      (let* ((polys (qh3-merge-coplanar pv tris (* 1000.0 tol)))
             (cells (make-hash-table :test #'eq)) faces vs es)
        (dolist (poly polys)
          (push (make-face-from-vertices
                 (mapcar #'(lambda (i) (or (gethash i cells) (setf (gethash i cells) (list (copy-seq (elt pv i))))))
                         poly))
                faces))
        (maphash #'(lambda (i c) (push (car c) vs)) cells)
        (setq es (remove-duplicates (apply #'append (send-all faces :edges))))
        (instance *body-class* :init :faces faces :edges es :vertices vs
                  :primitive (list :convex-hull vs)))))))

;;;
;;; 当たり判定の形の表示
;;;
(defvar *kxr-cv-min-size* 6.0)
(defvar *kxr-cv-colors*
  (list #f(0.55 0.68 0.85) #f(0.62 0.80 0.66) #f(0.85 0.72 0.55) #f(0.74 0.62 0.86) #f(0.58 0.80 0.84) #f(0.86 0.62 0.66)))

(defun kxr-cv-robots (&optional (objs (send *irtviewer* :objects)))
  "表示中の robot-model（bvh のモデルは除く）"
  (remove-if-not #'(lambda (o) (and (derivedp o robot-model)
                                    (not (and (boundp 'bvh-robot-model) (derivedp o (symbol-value 'bvh-robot-model))))))
                 objs))

(defun kxr-cv-body-points (body link-inv)
  "部品 body の頂点（リンク座標）。eus2urdf.l の当たり判定（*collision-source* :body）と同じく EusLisp の body の頂点"
  (send body :worldcoords)
  (mapcar #'(lambda (v) (send link-inv :transform-vector v)) (send body :vertices)))

(defun kxr-cv-source-robot (robot)
  "部品（EusLisp の body）を持つロボット。make-kxr-robot のふつうの読み込み（:model :auto）は
eusmodels/*.l の、リンクごとに 1 つの collada-body（全部品を 1 つのメッシュにまとめたもの）なので、
そのときは同じ名前のロボットを部品から作り直して（kxr-create-robot :model nil。viewer も
*robot* も変えない）、そちらの body を使う。"
  (if (some #'(lambda (l) (> (length (send l :bodies)) 1)) (send robot :links))
      robot
    (or (get robot :kxr-cv-source)
        (let ((keep (if (boundp '*robot*) *robot*)) src)
          (format t ";; kxr-collision-view: ~A を部品から作り直します~%" (send robot :name))
          (setq src (kxr-create-robot (string-downcase (send robot :name)) :model nil))
          (if (boundp '*robot*) (setq *robot* keep))
          (unless (= (length (send src :links)) (length (send robot :links)))
            (error "kxr-collision-view: ~A のリンクの数が合いません (~A と ~A)" (send robot :name)
                   (length (send robot :links)) (length (send src :links))))
          (setf (get robot :kxr-cv-source) src)))))

(defun kxr-cv-compute (robot)
  "robot の全リンクの凸包を計算して ((link-name mode index tris) ...) を返す。mode は link か part、
tris は外向きの三角形の頂点を 9 個ずつ並べた float-vector（リンク座標）。
部品は src（kxr-cv-source-robot）のリンクの body。src のリンクは robot のリンクと同じ順番。
頂点は、src を robot と同じ姿勢・位置にして、いったん世界座標にしてから robot のリンク座標にする。"
  (let ((src (kxr-cv-source-robot robot)) res (t0 (unix:ptimes)) (ng 0))
    (unless (eq src robot)
      ;; 同じ関節角にして、根元のリンクが robot の根元のリンクと重なるように src 全体を動かす
      ;; （eusmodels のモデルと部品から作ったモデルは、ロボット自身の原点の取り方が違う）
      (send src :angle-vector (send robot :angle-vector))
      (let* ((rl (car (send robot :links))) (sl (car (send src :links)))
             (tr (send (send rl :copy-worldcoords) :transform (send (send sl :worldcoords) :inverse-transformation))))
        (send src :newcoords (send (send src :copy-worldcoords) :transform tr :world)))
      (send src :worldcoords))
    (mapc #'(lambda (l sl)
              (let* ((inv (send (send l :worldcoords) :inverse-transformation))
                     (parts (mapcar #'(lambda (b) (kxr-cv-body-points b inv)) (send sl :bodies)))
                     (big (remove-if-not
                           #'(lambda (pt) (and (>= (length pt) 4)
                                               (let ((bb (geo::make-bounding-box pt)))
                                                 (> (distance (send bb :maxpoint) (send bb :minpoint)) *kxr-cv-min-size*))))
                           parts))
                     (lt (kxr-cv-hull-tris (apply #'append parts))))
                (if lt (push (list (send l :name) 'link 0 lt) res) (incf ng))
                (if (<= (length big) 1)
                    (if lt (push (list (send l :name) 'part 0 lt) res))
                  (let ((k 0))
                    (dolist (pt big)
                      (let ((tk (kxr-cv-hull-tris pt)))
                        (if tk (push (list (send l :name) 'part k tk) res) (incf ng)))
                      (incf k))))))
          (send robot :links) (send src :links))
    (format t ";; kxr-collision-view: quickhull-3d ~A s~A~%" (/ (- (car (unix:ptimes)) (car t0)) 100.0)
            (if (> ng 0) (format nil "（作れなかった凸包 ~A 個）" ng) ""))
    (nreverse res)))

(defun kxr-cv-hull-tris (pts)
  "pts の凸包の外向きの三角形を、頂点 9 個ずつの float-vector にする。作れなければ nil"
  (let ((tris (quickhull-3d pts :result :triangles)) vals)
    (dolist (t3 tris)
      (dolist (v t3) (push (elt v 0) vals) (push (elt v 1) vals) (push (elt v 2) vals)))
    (if vals (coerce (nreverse vals) float-vector))))

;; 凸包の glvertices。gl::glvertices の :vertices は局所座標の外接箱の頂点を返すので、(objects ...) の
;; look-all が原点のまわりの小さな箱に寄ってしまう。世界座標にして返す。
(defclass kxr-cv-hull :super gl::glvertices :slots ())
(defmethod kxr-cv-hull
  (:vertices ()
   (let ((c (send self :worldcoords)))
     (mapcar #'(lambda (v) (send c :transform-vector v)) (send-super :vertices)))))

(defun kxr-cv-glvertices (tris color alpha)
  "三角形の列（9 個ずつ）から glvertices を作る"
  (let* ((n (/ (length tris) 9))
         (mat (make-matrix (* 3 n) 3)) (nom (make-matrix (* 3 n) 3))
         (idx (instantiate integer-vector (* 3 n))) g)
    (dotimes (i n)
      (let* ((a (subseq tris (* 9 i) (+ (* 9 i) 3)))
             (b (subseq tris (+ (* 9 i) 3) (+ (* 9 i) 6)))
             (c (subseq tris (+ (* 9 i) 6) (+ (* 9 i) 9)))
             (nm (normalize-vector (v* (v- b a) (v- c a)))))
        (dotimes (k 3)
          (setf (matrix-row mat (+ (* 3 i) k)) (elt (list a b c) k))
          (setf (matrix-row nom (+ (* 3 i) k)) nm))))
    (dotimes (i (length idx)) (setf (elt idx i) i))
    (setq g (instance kxr-cv-hull :init
                      (list (list (list :type :triangles) (list :vertices mat) (list :normals nom) (list :indices idx)))))
    (send g :set-color color alpha)
    g))

(defun kxr-cv-hulls (robot mode alpha)
  "robot の mode（:link か :part）の凸包を作ってリンクに付ける。作ったものは robot に覚えておく"
  (let ((key (intern (format nil "KXR-CV-~A-~A" mode alpha) "KEYWORD")))
    (or (get robot key)
        (let ((data (or (get robot :kxr-cv-data) (setf (get robot :kxr-cv-data) (kxr-cv-compute robot))))
              (sym (if (eq mode :link) 'link 'part)) hulls (i 0))
          (dolist (l (send robot :links))
            (let ((col (elt *kxr-cv-colors* (mod i (length *kxr-cv-colors*)))))
              (incf i)
              (dolist (d data)
                (when (and (string= (car d) (send l :name)) (eq (cadr d) sym))
                  (let ((g (kxr-cv-glvertices (cadddr d) col alpha)))
                    (send g :newcoords (send l :copy-worldcoords))
                    (send l :assoc g)
                    (push g hulls))))))
          (format t ";; kxr-collision-view: ~A ~A hulls~%" (send robot :name) (length hulls))
          (setf (get robot key) (nreverse hulls))))))

;; 表示モード。nil ならふつうの表示。x::draw-things（irtviewer が (objects ...) のたびに描く物の一覧を
;; 作る関数）を包んで、モードが付いているときはロボットの代わりに凸包を返す。こうしておくと、bvh-demo.l の
;; bvh2eus のように (objects ...) を呼び直す処理のあとでも、同じモードのまま表示される。
(defvar *kxr-cv-mode* nil)
(unless (fboundp 'x::kxr-cv-draw-things-orig)
  (setf (symbol-function 'x::kxr-cv-draw-things-orig) (symbol-function 'x::draw-things)))
(defun x::draw-things (objs)
  (cond
   ((null objs) nil)
   ((consp objs) (append (x::draw-things (car objs)) (x::draw-things (cdr objs))))
   ((and *kxr-cv-mode* (car (kxr-cv-robots (list objs))))
    (let* ((base (if (member *kxr-cv-mode* '(:link :link+)) :link :part))
           (overlay (member *kxr-cv-mode* '(:link+ :part+))))
      (append (if overlay (x::kxr-cv-draw-things-orig objs))
              (kxr-cv-hulls objs base (if overlay 0.45 nil)))))
   (t (x::kxr-cv-draw-things-orig objs))))

;; irtviewer の :objects はコンパイル済みで、上の x::draw-things を呼ばないので、同じ中身で定義し直す
;; （jskeus irtviewer.l の x::irtviewer :objects と同じ。違いは draw-things が上の関数になることだけ）
(in-package "X")
(defmethod irtviewer
  (:objects
   (&rest args)
   (when args
     (cond
      ((null (car args)) (setq objects nil))
      ((consp (car args)) (setq objects (car args)))
      ((atom (car args)) (setq objects (append args objects)))))
   (send-all objects :worldcoords)
   (setq draw-things (draw-things objects))
   objects))
(in-package "USER")

(defun kxr-collision-view (&optional (mode :part))
  "irtviewer の表示を :visual / :link / :part / :link+ / :part+ に切り替える（+ は見た目に重ねて半透明）"
  (unless (member mode '(:visual :link :part :link+ :part+))
    (error "kxr-collision-view: mode は :visual :link :part :link+ :part+ のどれか"))
  (setq *kxr-cv-mode* (if (eq mode :visual) nil mode))
  (let ((objs (send *irtviewer* :objects)))   ; (objects) は look-all で視点を変えるので使わない
    (when objs
      (send *irtviewer* :objects objs)   ; 描く物の一覧を作り直す（ここで上の x::draw-things が呼ばれる）
      (send *irtviewer* :draw-objects))
    (format t ";; kxr-collision-view ~A (robots ~A)~%" mode (length (kxr-cv-robots objs)))
    mode))
