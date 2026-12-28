;;; kxr-terrain.l : 歩行の学習 (walking-kxr-rl, mjlab) で使う地形を EusLisp の body で作り、irtviewer に出す（2026-12-28）
;;;
;;;   (load "kxr-terrain.l")
;;;   (setq tr (kxr-terrain :stairs-up :difficulty 0.8 :preset :l2s))   ;; body のリスト
;;;   (objects (append (list *robot*) tr))                              ;; ロボットと一緒に出す
;;;   (kxr-terrain-objects :slope-up :difficulty 0.8)                   ;; 今の objects に地形を足す (前の地形は外す)
;;;   (kxr-terrain-objects nil)                                         ;; 地形を外す
;;;   (kxr-terrain-grid :preset :l2s)                                   ;; 学習の地形の並び (種類 × 難しさ) を全部
;;;
;;; 地形の種類: :flat :slope-up :slope-down :rough :waves :stairs-up :stairs-down
;;;   ロボットはタイルの中央に立つ。slope-up / stairs-up は中央がくぼみで外へ向かって上り、
;;;   slope-down / stairs-down は中央が頂上で外へ向かって下り（mjlab の inverted と同じ）。
;;; 大きさは walking-kxr-rl/kxr_rl/terrain.py と mjlab の HfPyramidSlopedTerrainCfg /
;;;   Box(Inverted)PyramidStairsTerrainCfg と同じ式（m を mm にする）:
;;;   坂   : 高さ = H (1-|u|)(1-|v|)、H = slope*d * (内側の幅)/2、中央の平らな所 (platform 0.3 m) で頭打ち
;;;   階段 : 段の数 = int((タイル - 2 縁 - platform) / (2 tread))、外から k 段目の高さ (k+1) h
;;; :preset :default は terrain.py の既定 (坂 0.36、段 12 mm、踏み面 8 cm)、
;;;   :l2s は kxrl2s 系の地形の学習 (ts_sweep.sh / ts_any.sh: 坂 0.33、段 35 mm、踏み面 12 cm、格子 4 cm)。
;;; :origin :center (既定) はロボットの立つ中央の面を z = 0 にする。:tile はタイルの左下の縁を z = 0 にする。
;;; :rough は学習とまったく同じ乱数の凹凸を使う。kxr-terrain-data/terrain_<preset>.l は
;;;   walking-kxr-rl/tools/dump_terrain.py が mjlab の地形生成器を学習と同じ設定・同じ種 (seed 42) で動かして
;;;   書き出した高さ (MuJoCo の hfield そのもの)。:difficulty で段 (row = floor(10 d)) を、:column で何列目の凹凸かを選ぶ。
;;;   :tile が 1 m でないときは格子をタイルの大きさに伸び縮みさせ、:rough-scale で高さを何倍かにする (kxr-terrain-robot.l が使う)。
;;;   mjlab の凹凸は難しさで大きさが変わらない (どの段も 0〜10 mm)。段ごと・列ごとに乱数が違うだけ。

(provide :kxr-terrain)

(defvar *kxr-terrain-presets*
  '((:default :slope 0.36 :stair 0.012 :tread 0.08 :noise 0.010 :wave 0.015 :hs 0.02)
    (:l2s     :slope 0.33 :stair 0.035 :tread 0.12 :noise 0.010 :wave 0.015 :hs 0.04)))
(defvar *kxr-terrain-types* '(:flat :slope-up :slope-down :rough :waves :stairs-up :stairs-down))
(defvar *kxr-terrain-colors*
  '((:flat . #f(0.78 0.80 0.83)) (:slope-up . #f(0.62 0.74 0.86)) (:slope-down . #f(0.55 0.68 0.82))
    (:rough . #f(0.76 0.70 0.60)) (:waves . #f(0.66 0.78 0.70))
    (:stairs-up . #f(0.86 0.72 0.55)) (:stairs-down . #f(0.80 0.64 0.50)) (:border . #f(0.60 0.62 0.66))))
(defvar *kxr-terrain-objects* nil "kxr-terrain-objects で足した地形の body")
(defvar *kxr-terrain-data-dirs*
  (list "kxr-terrain-data/" (format nil "~A/kxreus/kxr-terrain-data/" (unix:getenv "HOME"))))
(defvar *kxr-terrain-data* nil "読み込んだ学習の地形のデータ ((preset . plist) ...)")

(defun kxr-terrain-data (preset)
  "学習の地形の高さのデータ (dump_terrain.py が書いたもの) を読む。無ければ nil"
  (or (cdr (assoc preset *kxr-terrain-data*))
      (let ((fn (find-if #'probe-file
                         (mapcar #'(lambda (d) (format nil "~Aterrain_~A.l" d (string-downcase (string preset))))
                                 *kxr-terrain-data-dirs*))))
        (when fn
          (let ((d (with-open-file (f fn) (read f))))
            (push (cons preset d) *kxr-terrain-data*)
            d)))))

(defun kxr-terrain-data-tile (preset type row &optional (k 0))
  "学習の地形の row 段目で、type の列のうち k 番目の高さのタイル (plist)"
  (let* ((d (kxr-terrain-data preset))
         (tiles (remove-if-not #'(lambda (tl) (and (eq (cadr (member :type tl)) type) (= (cadr (member :row tl)) row)))
                               (cadr (member :tiles d)))))
    (when tiles
      (setq tiles (sort tiles #'< #'(lambda (tl) (cadr (member :col tl)))))
      (elt tiles (mod k (length tiles))))))

(defun kxr-terrain-param (preset key &optional val)
  (or val (cadr (member key (cdr (assoc preset *kxr-terrain-presets*))))))

;; ---------------------------------------------------------------------
;; 高さの場 (z = fn(x, y), mm) から閉じた body を作る: 上面は三角形、側面 4 枚、底面
(defun kxr-terrain-hfield-body (fn size hs &key (base 10.0))
  "size: タイルの一辺 (mm)、hs: 格子 (mm)。中心が原点"
  (let* ((n (max 1 (round (/ size hs)))) (d (/ size n)) (h0 (* -0.5 size))
         (top (make-array (list (1+ n) (1+ n)))) (zmin 1e20) bot faces cells
         (vert #'(lambda (p) (let ((c (list p))) (push c cells) c))))
    (dotimes (i (1+ n))
      (dotimes (j (1+ n))
        (let* ((x (+ h0 (* i d))) (y (+ h0 (* j d))) (z (funcall fn x y)))
          (setq zmin (min zmin z))
          (setf (aref top i j) (funcall vert (float-vector x y z))))))
    (setq zmin (- zmin base))
    (setq bot (mapcar #'(lambda (ij) (funcall vert (float-vector (+ h0 (* (car ij) d)) (+ h0 (* (cadr ij) d)) zmin)))
                      (list (list 0 0) (list n 0) (list n n) (list 0 n))))
    ;; 上面 (上から見て反時計回り)
    (dotimes (i n)
      (dotimes (j n)
        (let ((a (aref top i j)) (b (aref top (1+ i) j)) (c (aref top (1+ i) (1+ j))) (e (aref top i (1+ j))))
          (push (make-face-from-vertices (list a b c)) faces)
          (push (make-face-from-vertices (list a c e)) faces))))
    ;; 側面 (外から見て反時計回り): 下の 2 点 + 上の辺
    (let (l)
      (setq l nil) (dotimes (i (1+ n)) (push (aref top i 0) l))          ;; y = 0 : 上の辺を x の大きい順
      (push (make-face-from-vertices (append (list (elt bot 0) (elt bot 1)) l)) faces)
      (setq l nil) (dotimes (j (1+ n)) (push (aref top n j) l))          ;; x = n
      (push (make-face-from-vertices (append (list (elt bot 1) (elt bot 2)) l)) faces)
      (setq l nil) (dotimes (i (1+ n)) (push (aref top (- n i) n) l))    ;; y = n : x の小さい順に下を回る
      (push (make-face-from-vertices (append (list (elt bot 2) (elt bot 3)) l)) faces)
      (setq l nil) (dotimes (j (1+ n)) (push (aref top 0 (- n j)) l))    ;; x = 0
      (push (make-face-from-vertices (append (list (elt bot 3) (elt bot 0)) l)) faces))
    (push (make-face-from-vertices (list (elt bot 0) (elt bot 3) (elt bot 2) (elt bot 1))) faces)
    (let ((eh (make-hash-table :test #'eq)) es)
      (dolist (f faces) (dolist (e (send f :edges)) (unless (gethash e eh) (setf (gethash e eh) t) (push e es))))
      (instance *body-class* :init :faces faces :edges es :vertices (mapcar #'car cells)))))

;; 箱 (中心 cx cy、上面 ztop、厚さ th)
(defun kxr-terrain-box (sx sy th cx cy ztop)
  (let ((b (make-cube sx sy th)))
    (send b :locate (float-vector cx cy (- ztop (* 0.5 th))) :world)
    (send b :worldcoords)
    b))

;; ---------------------------------------------------------------------
(defun kxr-terrain (type &key (difficulty 0.8) (preset :default) slope stair tread noise wave hs
                         (tile 1.0) (border 0.05) (platform 0.3) (origin :center) (seed 1) (column 0) (rough-scale 1.0) (base 10.0))
  "地形 type のタイル 1 枚を body のリストで返す (mm)。値は m で与える (slope は勾配 rise/run)"
  (let* ((mm 1000.0) (size (* tile mm)) (bw (* border mm)) (pw (* platform mm))
         (slope (* difficulty (kxr-terrain-param preset :slope slope)))
         (sh (* difficulty mm (kxr-terrain-param preset :stair stair)))
         (tw (* mm (kxr-terrain-param preset :tread tread)))
         (ns (* difficulty mm (kxr-terrain-param preset :noise noise)))
         (wa (* difficulty mm (kxr-terrain-param preset :wave wave)))
         (gs (* mm (kxr-terrain-param preset :hs hs)))
         (inner (- size (* 2 bw))) (half (* 0.5 inner))
         (col (cdr (assoc type *kxr-terrain-colors*)))
         bodies zc)
    (case type
      (:flat (push (kxr-terrain-box size size base 0 0 0) bodies) (setq zc 0.0))
      ((:slope-up :slope-down)
       (let* ((hmax (* (if (eq type :slope-up) -1 1) slope half))
              (zpf (* hmax (expt (- 1.0 (/ (* 0.5 pw) half)) 2)))
              (lo (min 0.0 zpf)) (hi (max 0.0 zpf)))
         (push (kxr-terrain-hfield-body
                #'(lambda (x y)
                    (if (or (> (abs x) half) (> (abs y) half)) 0.0
                      (max lo (min hi (* hmax (- 1.0 (/ (abs x) half)) (- 1.0 (/ (abs y) half)))))))
                size gs :base (+ base (abs hmax)))
               bodies)
         (setq zc zpf)))
      (:rough
       (let* ((row (max 0 (min 9 (floor (* 10 difficulty)))))
              (tl (kxr-terrain-data-tile preset :rough row column)))
         (cond
          (tl
           ;; 学習と同じ高さ: MuJoCo の hfield の格子点 (nrow × ncol、タイル全体に等間隔) をそのまま使う
           (let* ((nc (cadr (member :ncol tl))) (nr (cadr (member :nrow tl)))
                  (hv (cadr (member :heights tl))) (z0 (cadr (member :z tl)))
                  (d (/ size (1- nc))) (h0 (* -0.5 size))
                  (fn #'(lambda (x y)
                          (let ((c (max 0 (min (1- nc) (round (/ (- x h0) d)))))
                                (r (max 0 (min (1- nr) (round (/ (- y h0) d))))))
                            (* rough-scale (+ z0 (aref hv (+ (* r nc) c))))))))
             (push (kxr-terrain-hfield-body fn size d :base base) bodies)
             (setq zc (funcall fn 0.0 0.0))
             (format t ";; kxr-terrain: :rough = training tile row ~A col ~A (~A)~%" row (cadr (member :col tl)) preset)))
          (t
           ;; データが無いとき: 格子の点ごとに 0..noise の高さ (1 mm 刻み)。乱数は (x, y, seed) から決まる式
           (warn ";; kxr-terrain: no training terrain data for ~A, rough uses a stand-in pattern~%" preset)
           (push (kxr-terrain-hfield-body
                  #'(lambda (x y)
                      (if (or (> (abs x) half) (> (abs y) half)) 0.0
                        (let* ((v (* 43758.5453 (sin (+ (* 0.129898 x) (* 0.78233 y) (* 37.719 seed)))))
                               (fr (- v (floor v))))
                          (float (round (* fr ns))))))
                  size gs :base base)
                 bodies)
           (setq zc 0.0)))))
      (:waves
       (let ((nw 3))
         (push (kxr-terrain-hfield-body
                #'(lambda (x y)
                    (if (or (> (abs x) half) (> (abs y) half)) 0.0
                      (* 0.5 wa (+ (sin (/ (* 2 pi nw (+ x half)) inner)) (cos (/ (* 2 pi nw (+ y half)) inner))))))
                size gs :base (+ base wa))
               bodies)
         (setq zc (* 0.5 wa (+ (sin (* pi nw)) (cos (* pi nw)))))))
      ((:stairs-up :stairs-down)
       (let* ((n (max 0 (floor (/ (- inner pw) (* 2 tw)))))
              (sgn (if (eq type :stairs-up) -1 1))
              (th (+ base (* (+ n 1) sh))))
         ;; 縁 (高さ 0)
         (dolist (s (list (list size bw 0 (* 0.5 (- size bw))) (list size bw 0 (* -0.5 (- size bw)))
                          (list bw inner (* 0.5 (- size bw)) 0) (list bw inner (* -0.5 (- size bw)) 0)))
           (let ((b (kxr-terrain-box (elt s 0) (elt s 1) base (elt s 2) (elt s 3) 0.0)))
             (send b :set-color (cdr (assoc :border *kxr-terrain-colors*))) (push b bodies)))
         ;; 外から k 段目の輪: 高さ sgn (k+1) sh、幅 tw の 4 本の帯
         (dotimes (k n)
           (let* ((w (- inner (* 2 k tw))) (z (* sgn (+ k 1) sh)) (o (- (* 0.5 w) (* 0.5 tw))) (wi (- w (* 2 tw))))
             (dolist (s (list (list w tw 0 o) (list w tw 0 (- o)) (list tw wi o 0) (list tw wi (- o) 0)))
               (push (kxr-terrain-box (elt s 0) (elt s 1) th (elt s 2) (elt s 3) z) bodies))))
         ;; 中央の平らな所
         (let* ((w (- inner (* 2 n tw))))
           (setq zc (* sgn (+ n 1) sh))
           (push (kxr-terrain-box w w th 0 0 zc) bodies)))))
    (dolist (b bodies) (unless (get b :face-color) (send b :set-color col)))
    (when (eq origin :center)
      (dolist (b bodies) (send b :translate (float-vector 0 0 (- zc)) :world) (send b :worldcoords)))
    (dolist (b bodies) (setf (get b :kxr-terrain) (list type difficulty preset)))
    (format t ";; kxr-terrain: ~A difficulty ~A (~A): ~A bodies, centre ~A mm~%" type difficulty preset (length bodies)
            (/ (round (* 10 zc)) 10.0))
    (reverse bodies)))

(defun kxr-terrain-objects (type &rest args &key (pos #f(0 0 0)) &allow-other-keys)
  "今の irtviewer の objects から前に足した地形を外し、地形 type (nil なら外すだけ) を足す"
  (let ((objs (remove-if #'(lambda (o) (member o *kxr-terrain-objects*)) (send *irtviewer* :objects))))
    (setq *kxr-terrain-objects*
          (if type (apply #'kxr-terrain type
                          (let (l (a args)) (while a (unless (eq (car a) :pos) (push (car a) l) (push (cadr a) l)) (setq a (cddr a))) (nreverse l)))
            nil))
    (dolist (b *kxr-terrain-objects*) (send b :translate pos :world) (send b :worldcoords))
    (objects (append objs *kxr-terrain-objects*))
    *kxr-terrain-objects*))

(defun kxr-terrain-grid (&key (types *kxr-terrain-types*) (difficulties '(0.2 0.5 0.8 1.0)) (preset :default)
                              (tile 1.0) (gap 0.1) (add t))
  "学習の地形の並び: 列 = 種類、行 = 難しさ。:add t なら今の objects に足す。body のリストを返す"
  (let ((step (* 1000.0 (+ tile gap))) bodies)
    (dotimes (r (length difficulties))
      (dotimes (c (length types))
        (dolist (b (kxr-terrain (elt types c) :difficulty (elt difficulties r) :preset preset :tile tile :origin :tile))
          (send b :translate (float-vector (* c step) (* r step) 0) :world) (send b :worldcoords)
          (push b bodies))))
    (when add
      (let ((objs (remove-if #'(lambda (o) (member o *kxr-terrain-objects*)) (send *irtviewer* :objects))))
        (setq *kxr-terrain-objects* bodies)
        (objects (append objs bodies))))
    bodies))
