;;;
;;; record-step-video.l : STEPから読み込んだロボットを動かしてirtviewerの画面を連番画像にする
;;;
;;;   (offscreen viewer なので xvfb-run でも動く)
;;;   $ xvfb-run -a -s "-screen 0 1280x1024x24" irteusgl record-step-video.l \
;;;       "(record-step-robot \"~/kxreus/stps/kxrl2l5a3h2.stp\" \"/tmp/frames\")" "(exit)"
;;;   $ ffmpeg -framerate 30 -i /tmp/frames/f%04d.ppm -pix_fmt yuv420p out.mp4
;;;
(load "~/kxreus/eusrc.l")
(load "~/kxreus/step-model.l")

(defun step-motion-av (av0 joints k nframes &key (amp 25.0))
  "全関節を位相をずらした正弦波で動かす(関節の可動範囲内)"
  (let ((av (copy-seq av0)) (i 0) (ph (/ (* 2 pi k) nframes)))
    (dolist (j joints)
      (let ((dof (send j :joint-dof)))
        (dotimes (d dof)
          (let* ((a (if (derivedp j linear-joint) (* 0.4 amp) amp)))
            (setf (elt av i) (+ (elt av i) (* a (sin (+ ph (* 0.7 i))))))
            (incf i)))))
    av))

(defun record-step-robot (stp dir &key (nframes 150) (size 480) (lra 30) (uda 20) (rotate 50)
                              (background #f(0.92 0.95 1.0)) (compare nil) (amp 18.0))
  "stpを読み込み、nframes枚の画像をdir/f0000.ppm..に書く。compareに元のロボットを渡すと左に並べて同じ動きをさせる"
  (unless (probe-file dir) (unix:system (format nil "mkdir -p ~A" dir)))
  (let* ((r (load-step-robot stp :verbose nil))
         (objs (list r)) av0)
    (when compare
      ;; 元のモデルを左、STEPから読み込んだモデルを右に並べる
      (let* ((bb (make-bounding-box (flatten (send-all (send compare :bodies) :vertices))))
             (w (* 1.3 (elt (send bb :diagonal) 1))))
        ;; 正面(+x側)から見て +y が右なので、元のモデルを -y(左)、STEPのモデルを +y(右)に置く
        (send compare :locate (float-vector 0 (* -0.5 w) 0) :world)
        (send r :locate (float-vector 0 (* 0.5 w) 0) :world)
        (push compare objs)))
    ;; xvfb上でも描けるようにオフスクリーン(pixmap)のviewerを使う
    (unless (and (boundp '*irtviewer*) *irtviewer*)
      (make-irtviewer-no-window :width size :height size))
    (send *irtviewer* :change-background background)
    (objects objs)
    (send r :reset-pose)
    (if compare (send compare :angle-vector (send r :angle-vector)))
    (setq av0 (send r :angle-vector))
    ;; 動作中の全姿勢が画面に入るように、全フレームの頂点のbounding-boxで視点を決める
    (let (bb)
      (dotimes (k nframes)
        (when (= (mod k 5) 0)
          (let ((av (step-motion-av av0 (send r :joint-list) k nframes :amp amp)))
            (send r :angle-vector av)
            (if compare (send compare :angle-vector av))
            (dolist (o objs)
              (send-all (send o :bodies) :worldcoords)
              (let ((b (make-bounding-box (flatten (send-all (send o :bodies) :vertices)))))
                (setq bb (if bb (send bb :union b) b)))))))
      (send r :angle-vector av0)
      (send *irtviewer* :look-all bb))
    (dotimes (k nframes)
      (let ((av (step-motion-av av0 (send r :joint-list) k nframes :amp amp)))
        (send r :angle-vector av)
        (if compare (send compare :angle-vector av))
        (send *irtviewer* :look1 (send *irtviewer* :viewtarget)
              (+ lra (* rotate (sin (/ (* 2 pi k) nframes)))) uda)
        (send *irtviewer* :draw-objects)
        (image::write-image-file (format nil "~A/f~A.ppm" dir (let ((s (format nil "000~A" k))) (subseq s (- (length s) 4))))
                                 (send *irtviewer* :viewer :viewsurface :getglimage))))
    r))
