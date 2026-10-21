;;;
;;; stps/convert-samples.l : サンプルロボットをSTEPに変換する
;;;
;;;   $ cd ~/kxreus && irteusgl stps/convert-samples.l
;;;   $ cd ~/kxreus && irteusgl stps/convert-samples.l "(convert-kxr-samples '(\"kxrl4t\"))"
;;;
;;;  stps/<robot>.stp              : make-kxr-robot "robot" :model nil (winged-edge) のSTEP
;;;  stps/irteus-demo/<model>.stp  : ~/jskeus/irteus/demo のサンプルモデルのSTEP
;;;
(defvar *stps-dir*
  (let ((d (car *loader-current-directory*)))
    (if (and d (> (length d) 0) (eq (elt d 0) #\/)) (string-right-trim "/" d)
      (format nil "~A/stps" (unix:getwd)))))
;; ~/.eusrc が別のディレクトリ(khieus等)を指していても kxreus のファイルを使う
(load (format nil "~A/../eusrc.l" *stps-dir*))
(load (format nil "~A/../eus2step.l" *stps-dir*))
(load (format nil "~A/../step-model.l" *stps-dir*))

(defvar *kxr-sample-robots*
  '("kxrl2l5a3h2"   ;; humanoid (5dof legs, 3dof arms, 2dof head)
    "kxrl2l2a6h2"   ;; humanoid with M5StickV head
    "kxrl2l6a6h2"   ;; humanoid (6dof legs, 6dof arms)
    "kxrl4b2"       ;; quadruped with a tail (extra limb :tail)
    "kxrl4d"        ;; dog type quadruped
    "kxrl4c"        ;; centaur type (4 legs + 2 arms + head + torso, 37 joints)
    "kxrl6"         ;; hexapod
    "kxra6g"        ;; humanoid with 6dof arms and grippers
    ))

(defun convert-kxr-samples (&optional (names *kxr-sample-robots*))
  (unless (fboundp 'make-kxr-robot) (require :rcb4robots))
  (dolist (n names)
    (let ((t0 (car (unix:ptimes))))
      (kxr-robot-to-step n :dir *stps-dir* :verbose nil)
      (format t ";; ~A : ~A sec~%" n (/ (- (car (unix:ptimes)) t0) 100.0)))))

(defvar *irteus-demo-dir* (format nil "~A/irteus/demo" (unix:getenv "EUSDIR")))
(defun irteus-demo-models ()
  (dolist (f '("sample-arm-model.l" "sample-robot-model.l" "sample-hand-model.l"
               "sample-multidof-arm-model.l" "special-joints.l" "closed-loop.l"
               "crank-motion.l" "dual-arm-ik.l" "scene.l"))
    (load (format nil "~A/~A" *irteus-demo-dir* f)))
  (list (cons "sample-arm" #'(lambda () (instance sarmclass :init)))
        (cons "sample-robot" #'(lambda () (instance sample-robot :init)))
        (cons "sample-hand" #'(lambda () (instance sample-hand :init)))
        (cons "sample-multidof-arm" #'(lambda () (instance sample-multidof-arm-robot :init)))
        (cons "sample-legged-robot" #'(lambda () (instance sample-legged-robot-with-interlocking-joints :init)))
        (cons "sample-1dof-closed-link-robot" #'(lambda () (instance sample-1dof-closed-link-robot :init)))
        (cons "sample-2dof-closed-link-robot" #'(lambda () (instance sample-2dof-closed-link-robot :init)))
        (cons "sample-crank" #'(lambda () (instance sample-crank :init)))
        (cons "sample-broom" #'(lambda () (instance sample-broom :init)))
        (cons "sample-room-scene" #'(lambda () (instance sample-room-scene :init)))))

(defun convert-irteus-demo-samples ()
  (let ((dir (format nil "~A/irteus-demo" *stps-dir*)))
    (unless (probe-file dir) (unix:mkdir dir #o755))
    (dolist (m (irteus-demo-models))
      (dump-robot-step (funcall (cdr m)) (format nil "~A/~A.stp" dir (car m)) :name (car m) :verbose nil))))

(unless (boundp '*stps-no-auto*)
  (convert-irteus-demo-samples)
  (convert-kxr-samples)
  (exit))
