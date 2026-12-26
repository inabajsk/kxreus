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
;;;   (setq *robot* (make-kxrl2s-variant "kxrl2s-60x80"))  ;; = (make-kxr-robot "kxrl2s-60x80" ...)
;;;   (objects (list *robot*))
;;;   ;; URDF/STL の書き出し (walking-kxr-rl の学習用, urdfs/<name>/)
;;;   (kxrl2s-variant-urdf "kxrl2s-60x80")
;;;   ;; 全派生の URDF を書き出す
;;;   (kxrl2s-variant-urdf-all)
;;;   ;; EusLisp の native モデル models/<name>.l を書き出す (速く読める。kxrl2s-espnow.l が使う)
;;;   (kxrl2s-variant-model-all)
;;;
;;; 仕組み: 各派生は rcb4robotconfig.l の *kxrl2s-sole-variants* から "kxrl2s" と同じ
;;; 構成で :sole (:small 長さ 幅 厚さ tx ty tz r [heel]) だけ違う設定として登録されて
;;; いるので、make-kxr-robot で直接作れる。足平は kxrlinks.l の kxr-small-sole-foot が
;;; kxr-small-sole を kxr-sole の座標系 (厚さ +x, 長さ y, 幅 z で +z が外側) に合わせて作り、
;;; ankle-r リンクの一部として質量・重心・慣性も含めて作り直される。
;;; 足平の寸法を変えたときは glbodies/sole-<幅>x<長さ>*.gv (表示用メッシュのキャッシュ)
;;; を消してから作り直すこと。
;;;
(load "~/kxreus/eusrc.l")
(require :rcb4robots)
(provide :kxrl2s-variants)

(defun make-kxrl2s-variant (name)
  "rcb4robotconfig.l の設定 name (kxrl2s-<幅>x<長さ>) のロボットモデルを返す。"
  (unless (or (string= name "kxrl2s") (assoc name *kxrl2s-sole-variants* :test #'string=))
    (error "unknown kxrl2s variant ~A" name))
  (make-kxr-robot name :model nil :viewer nil :ri nil))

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
  (mapcar #'(lambda (v) (kxrl2s-variant-urdf (car v))) *kxrl2s-sole-variants*))

(defun kxrl2s-variant-model (name)
  "models/<name>.l (eus2native-collada の native モデル) を書き出す。
 書き出したあとは (load \"models/kxrl2s-60x80.l\") (kxrl2s-60x80) で rcb4robots なしに速く読める。"
  (require :eus2native-collada "~/kxreus/eus2native-collada.l")
  (native-robot-to-collada-file name :robot (make-kxrl2s-variant name)))

(defun kxrl2s-variant-model-all ()
  (mapcar #'(lambda (v) (kxrl2s-variant-model (car v))) *kxrl2s-sole-variants*))
