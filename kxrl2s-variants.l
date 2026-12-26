;;;
;;; kxrl2s-variants.l -- kxrl2s の足平を kxrsoles.l の足平に交換した派生モデル
;;;
;;;   kxrl2s-60x80   : (kxr-small-sole 80 60 8.0 3.0 3.0 2.5 18)  幅60 x 長さ80 x 厚さ8 mm
;;;   kxrl2s-70x100  : (kxr-small-sole 100 70 8.0 3.0 3.0 3.0 18) 幅70 x 長さ100 x 厚さ8 mm
;;;   kxrl2s-50x80   : (kxr-small-sole 80 50 8.0 3.0 3.0 2.0 16)  幅50 x 長さ80 x 厚さ8 mm
;;;   kxrl2s-40x80   : (kxr-small-sole 80 40 7.0 2.0 3.0 2.0 10)  幅40 x 長さ80 x 厚さ7 mm
;;;   kxrl2s-50x60   : (kxr-small-sole 60 50 6.0 2.5 2.5 3.0 8 25) 幅50 x 長さ60 x 厚さ6 mm (足首より前へ 5 mm)
;;;   kxrl2s-40x50   : (kxr-small-sole 50 40 6.0 2.5 2.5 3.0 7)   幅40 x 長さ50 x 厚さ6 mm
;;;   (標準の kxrl2s は KXR 純正足平 (kxr-sole) 約 67 x 107 x 10 mm)
;;;
;;; 使い方 (~/kxreus で):
;;;   $ irteusgl kxrl2s-variants.l
;;;   (setq *robot* (make-kxrl2s-variant "kxrl2s-60x80"))
;;;   (objects (list *robot*))
;;;   ;; URDF/STL の書き出し (walking-kxr-rl の学習用, urdfs/<name>/)
;;;   (kxrl2s-variant-urdf "kxrl2s-60x80")
;;;   ;; 全派生の URDF を書き出す
;;;   (kxrl2s-variant-urdf-all)
;;;   ;; EusLisp の native モデル models/<name>.l を書き出す (速く読める。kxrl2s-espnow.l が使う)
;;;   (kxrl2s-variant-model-all)
;;;
;;; 仕組み: kxr-foot-link (kxrlinks.l) は (kxr-sole) を呼んで足平ボディを作るので、
;;; ロボット生成中だけ kxr-sole を差し替える。足平は ankle-r リンクの一部として
;;; 質量・重心・慣性も含めて作り直される。
;;; kxr-sole の座標系は「厚さ方向 +x (x=0 が接地面), 長さ y, 幅 z (+z が外側へ広い)」、
;;; kxr-small-sole は「長さ x, 幅 y (yw>40 のとき +y 側へ (yw-40)/2 ずらす), 厚さ z
;;; (中心 z=0, 凹みが +z)」なので、x_s->y_k, y_s->z_k, z_s->x_k の回転で合わせる。
;;; これで幅のずれは純正足平と同じく外側に出る。
;;;
(load "~/kxreus/eusrc.l")
(require :rcb4robots)
(load "~/kxreus/kxrsoles.l")
(provide :kxrl2s-variants)

;; name -> kxr-small-sole の引数 (xw yw zw tx ty tz r)
(defparameter *kxrl2s-variants*
  '(("kxrl2s-60x80"  80 60 8.0 3.0 3.0 2.5 18)
    ("kxrl2s-70x100" 100 70 8.0 3.0 3.0 3.0 18)
    ;; save-soles の 80x50 / 80x40
    ("kxrl2s-50x80"  80 50 8.0 3.0 3.0 2.0 16)
    ("kxrl2s-40x80"  80 40 7.0 2.0 3.0 2.0 10)
    ;; save-quad-soles の 60x50 (4 脚用の inside ±23 は付けない)。かかとから足首まで 25 mm:
    ;; 足平は足首より前に 5 mm ずれる (実物どおり)
    ("kxrl2s-50x60"  60 50 6.0 2.5 2.5 3.0 8 25)
    ;; save-quad-soles のコメント行の 50x40 (前後対称に中心合わせ)
    ("kxrl2s-40x50"  50 40 6.0 2.5 2.5 3.0 7)))

;; kxr-foot-link は左右の足平を鉛直軸まわりに -90 度 / +90 度回して付けるので、
;; 左右の足で足平の前後が反転する。かかと位置 (heel) を指定した前後非対称な足平は、
;; 左足では heel を (長さ - heel) にして、両足とも同じ側にずれるようにする。
(defvar *kxrl2s-variant-limb* nil)

(defun kxrl2s-variant-sole (name)
  (let* ((args (copy-list (cdr (assoc name *kxrl2s-variants* :test #'string=))))
         (left-mirror (and (>= (length args) 8) (eq *kxrl2s-variant-limb* :lleg)))
         zw b)
    (unless args (error "unknown kxrl2s variant ~A" name))
    (when left-mirror
      (setf (elt args 7) (- (elt args 0) (elt args 7))))
    (setq zw (elt args 2)
          b (apply #'kxr-small-sole args))
    ;; small-sole 座標 -> kxr-sole 座標 (列 = e_xs,e_ys,e_zs の行き先 = e_yk,e_zk,e_xk)
    (send b :transform
          (make-coords :pos (float-vector (/ zw 2.0) 0 0)
                       :rot (make-matrix 3 3 '((0 0 1) (1 0 0) (0 1 0))))
          :world)
    (send b :set-color :gray20)
    ;; 表示用メッシュは glbodies/<名前>.gv にキャッシュされるので、形の違う左足は別名にする。
    ;; 足平の引数を変えたときは glbodies/sole-<寸法>*.gv を消してから作り直すこと
    (kxr-make-kxr-body (format nil "sole-~A~A" (subseq name 7) (if left-mirror "l" "")) b b nil)))

(defun make-kxrl2s-variant (name &key (base "kxrl2s"))
  "kxrl2s を生成し、足平だけ name の足平にしたロボットモデルを返す。"
  (let ((orig (symbol-function 'kxr-sole))
        (orig-foot (symbol-function 'kxr-foot-link)) r)
    (unwind-protect
        (progn
          (setf (symbol-function 'kxr-sole)
                #'(lambda () (kxrl2s-variant-sole name)))
          ;; どちらの足の足平を作っているかを kxrl2s-variant-sole に伝える
          (setf (symbol-function 'kxr-foot-link)
                #'(lambda (&rest args)
                    (let ((*kxrl2s-variant-limb*
                           (if (kxr-left-limb? (or (cadr (member :l/r args)) :lleg)) :lleg :rleg)))
                      (apply orig-foot args))))
          (setq r (make-kxr-robot base :model nil :viewer nil :ri nil)))
      (setf (symbol-function 'kxr-sole) orig)
      (setf (symbol-function 'kxr-foot-link) orig-foot))
    (send r :name name)
    r))

(defun kxrl2s-variant-urdf (name &key (root (concatenate string (unix:getenv "HOME") "/kxreus/urdfs")))
  "urdfs/<name>/urdf/<name>.urdf と meshes/*.stl を書き出す
 (標準 kxrl2s の urdfs/kxrl2s と同じ名前付け: リンク名の _2 を外す)。"
  (require :eus2urdf "~/kxreus/eus2urdf.l")
  (let* ((dir (format nil "~A/~A" root name))
         (urdf (format nil "~A/urdf/~A.urdf" dir name))
         (mesh (format nil "~A/meshes" dir)))
    (unix:system (format nil "mkdir -p ~A/urdf ~A" dir mesh))
    (native-robot-to-urdf-file name :robot (make-kxrl2s-variant name)
                               :outfile urdf :mesh-dir mesh)
    (unix:system
     (format nil "cd ~A && sed -i 's#filename=\"meshes/~A/#filename=\"package://~A/meshes/#g' urdf/~A.urdf && sed -i -E 's/\"([a-z0-9-]+)_2\"/\"\\1\"/g' urdf/~A.urdf && for f in meshes/*_2.stl; do mv \"$f\" \"${f%_2.stl}.stl\"; done; sed -i 's/_2\\.stl/.stl/g' urdf/~A.urdf"
             dir name name name name name))
    urdf))

(defun kxrl2s-variant-urdf-all ()
  (mapcar #'(lambda (v) (kxrl2s-variant-urdf (car v))) *kxrl2s-variants*))

(defun kxrl2s-variant-model (name)
  "models/<name>.l (eus2native-collada の native モデル) を書き出す。
 書き出したあとは (load \"models/kxrl2s-60x80.l\") (kxrl2s-60x80) で rcb4robots なしに速く読める。"
  (require :eus2native-collada "~/kxreus/eus2native-collada.l")
  (native-robot-to-collada-file name :robot (make-kxrl2s-variant name)))

(defun kxrl2s-variant-model-all ()
  (mapcar #'(lambda (v) (kxrl2s-variant-model (car v))) *kxrl2s-variants*))
