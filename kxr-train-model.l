;;;
;;; kxr-train-model.l
;;;
;;; EusLisp のロボットモデルから、walking-kxr-rl の学習に使うモデル一式を EusLisp だけで書き出す。
;;;   urdfs/<name>/urdf/<name>.urdf, urdfs/<name>/meshes/<link>.stl     (eus2urdf.l)
;;;   walking-kxr-rl/robot/mjcf/<name>/<name>.xml, assets/<link>.stl   (eus2mujoco.l の :train t)
;;;   walking-kxr-rl/robot/mjcf/<name>/home.json の base_height         (このファイル)
;;; Python (robot/build_mjcf.py・measure_home.py) を使わない。
;;;
;;; home.json の関節角 (joint_pos)・胴の向き (base_quat)・足の位置などはそのまま使い、
;;; base_height だけを、その姿勢でいちばん低いメッシュの頂点が床 (z=0) に来る胴の高さに計算し直す。
;;; 立ち姿勢そのものを一から探すとき (新しいロボット) は、これまでどおり measure_home.py を使う。
;;;
;;; 使い方:
;;;   (load "kxr-train-model.l")
;;;   (kxr-train-model "kxrl2s")                       ;; rcb4robotconfig.l の kxrl2s
;;;   (kxr-train-model "kxrl4t" :from "kxrl4t-c")      ;; 学習側の名前は kxrl4t、モデルは M5StickC つき
;;;   (kxr-train-model-all)                            ;; *kxr-train-models* の全部
;;;
(load (format nil "~A/kxreus/eusrc.l" (unix:getenv "HOME")))
(require :rcb4robots)
(require :eus2urdf (format nil "~A/kxreus/eus2urdf.l" (unix:getenv "HOME")))
(require :eus2mujoco (format nil "~A/kxreus/eus2mujoco.l" (unix:getenv "HOME")))

;; (学習側の名前  モデルの名前): 背中の M5 はベースつきの M5StickC (-c) / AtomS3 (-s3)
(defparameter *kxr-train-models*
  '(("kxrl4t" "kxrl4t-c") ("kxrl4d" "kxrl4d-c") ("kxrl6" "kxrl6-c")
    ("kxrl2g" "kxrl2g-s3") ("kxra6g" "kxra6g-s3")
    ("kxrl2s" "kxrl2s") ("kxrl2s-60x80" "kxrl2s-60x80") ("kxrl2s-70x100" "kxrl2s-70x100")
    ("kxrl2s-50x80" "kxrl2s-50x80") ("kxrl2s-40x80" "kxrl2s-40x80")
    ("kxrl2s-50x60" "kxrl2s-50x60") ("kxrl2s-40x50" "kxrl2s-40x50")))

;; 立ち姿勢を変えた学習用ロボット (kxr-train-stance で作る): (学習側の名前 もとの学習側の名前 . kxr-train-stance の引数)
(defparameter *kxr-train-stances*
  '(("kxra6g-leg" "kxra6g" :joint-pos nil :support ("lleg" "rleg") :no-ground ("larm" "rarm"))))

(defvar *kxr-train-kxreus-dir* (format nil "~A/kxreus" (unix:getenv "HOME")))

(defun kxr-train-mkdirs (&rest dirs)
  (dolist (d dirs) (unless (probe-file d) (unix:mkdir d))))

;; ---------------------------------------------------------------------
;; 小さな JSON の読み書き (home.json 用)
;;   オブジェクト -> (:obj (key . value) ...)   配列 -> (:arr value ...)
;;   文字列 -> 文字列   数・true・false・null -> (:raw . "元の綴り")  (数は書き戻すとき元のまま)
;; ---------------------------------------------------------------------
(defun kxr-json-skip (s)
  (let (c)
    (while (and (setq c (peek-char s nil nil)) (member c '(#\space #\tab #\newline #\return #\,)))
      (read-char s))
    c))

(defun kxr-json-read (s)
  (let ((c (kxr-json-skip s)))
    (cond
     ((= c #\{)
      (read-char s)
      (let (items)
        (while (not (= (kxr-json-skip s) #\}))
          (let ((k (kxr-json-read s)))
            (kxr-json-skip s) (read-char s) ;; ':'
            (push (cons k (kxr-json-read s)) items)))
        (read-char s)
        (cons :obj (nreverse items))))
     ((= c #\[)
      (read-char s)
      (let (items)
        (while (not (= (kxr-json-skip s) #\])) (push (kxr-json-read s) items))
        (read-char s)
        (cons :arr (nreverse items))))
     ((= c #\")
      (read-char s)
      (let (cs ch)
        (while (not (= (setq ch (read-char s)) #\"))
          (when (= ch #\\) (setq ch (read-char s)))
          (push ch cs))
        (coerce (nreverse cs) string)))
     (t
      (let (cs ch)
        (while (and (setq ch (peek-char s nil nil))
                    (not (member ch '(#\, #\} #\] #\space #\tab #\newline #\return))))
          (push (read-char s) cs))
        (cons :raw (coerce (nreverse cs) string)))))))

(defun kxr-json-indent (s n) (dotimes (i n) (write-byte #\space s)))

(defun kxr-json-write (v s &optional (ind 0))
  (cond
   ((stringp v)
    (write-byte #\" s)
    (dotimes (i (length v))
      (let ((ch (elt v i)))
        (when (member ch '(#\" #\\)) (write-byte #\\ s))
        (write-byte ch s)))
    (write-byte #\" s))
   ((eq (car v) :raw) (princ (cdr v) s))
   ((eq (car v) :obj)
    (if (null (cdr v)) (princ "{}" s)
      (progn
        (princ "{" s)
        (let ((first t))
          (dolist (kv (cdr v))
            (unless first (princ "," s)) (setq first nil)
            (terpri s) (kxr-json-indent s (+ ind 2))
            (kxr-json-write (car kv) s) (princ ": " s)
            (kxr-json-write (cdr kv) s (+ ind 2))))
        (terpri s) (kxr-json-indent s ind) (princ "}" s))))
   ((eq (car v) :arr)
    (if (null (cdr v)) (princ "[]" s)
      (progn
        (princ "[" s)
        (let ((first t))
          (dolist (x (cdr v))
            (unless first (princ "," s)) (setq first nil)
            (terpri s) (kxr-json-indent s (+ ind 2))
            (kxr-json-write x s (+ ind 2))))
        (terpri s) (kxr-json-indent s ind) (princ "]" s))))))

(defun kxr-json-get (obj key) (cdr (assoc key (cdr obj) :test #'equal)))
(defun kxr-json-set (obj key val)
  (let ((kv (assoc key (cdr obj) :test #'equal)))
    (if kv (setf (cdr kv) val) (nconc obj (list (cons key val))))
    obj))
(defun kxr-json-number (v) (read-from-string (cdr v)))

(defun kxr-json-read-file (path)
  (with-open-file (s path) (kxr-json-read s)))
(defun kxr-json-write-file (obj path)
  (with-open-file (s path :direction :output :if-exists :supersede)
    (kxr-json-write obj s) (terpri s)))

;; ---------------------------------------------------------------------
;; 立ち姿勢の胴の高さ
;; ---------------------------------------------------------------------
(defun kxr-train-base-height (robot home)
  "home.json の joint_pos (rad) と base_quat (w x y z) の姿勢で、いちばん低いメッシュの頂点が
z=0 に来るときのルートリンク (胴) の高さ [m]。メッシュは MJCF・URDF に書き出すものと同じ (link-local-faces)。"
  (let* ((jp (kxr-json-get home "joint_pos"))
         (q (mapcar #'kxr-json-number (cdr (kxr-json-get home "base_quat"))))
         (rot (quaternion2matrix (float-vector (elt q 0) (elt q 1) (elt q 2) (elt q 3))))
         (root (car (send robot :links)))
         (zmin 1e10))
    (when (find-method robot :neutral) (send robot :neutral))
    (dolist (kv (cdr jp))
      (let ((j (find (car kv) (send robot :joint-list)
                     :key #'(lambda (x) (string-downcase (string (send x :name)))) :test #'string=)))
        (unless j (error "kxr-train-base-height: no joint ~A" (car kv)))
        (send j :joint-angle (if (derivedp j rotational-joint) (rad2deg (kxr-json-number (cdr kv)))
                               (* 1000 (kxr-json-number (cdr kv)))))))
    (send robot :worldcoords)
    (progn
      (dolist (l (send robot :links))
        ;; ルートリンクから見たリンクの座標 -> base_quat で回す
        (let ((lc (send (send root :worldcoords) :transformation (send l :worldcoords))))
          (dolist (f (link-local-faces l))
            (dolist (v (send f :vertices))
              (let ((z (elt (transform rot (send lc :transform-vector v)) 2)))
                (if (< z zmin) (setq zmin z))))))))
    (* -0.001 zmin)))

;; ---------------------------------------------------------------------
;; メイン
;; ---------------------------------------------------------------------
(defun kxr-train-model (name &key (from name) robot (urdf t) (mjcf t) (home t)
                             (kxreus-dir *kxr-train-kxreus-dir*)
                             (wkr-dir (format nil "~A/walking-kxr-rl" kxreus-dir)))
  "学習側の名前 name で、モデル from (rcb4robotconfig.l の名前) の URDF・MJCF を書き出し、
home.json があれば base_height を更新する。"
  (unless robot (setq robot (make-kxr-robot from :model nil :viewer nil :ri nil)))
  (let* ((udir (format nil "~A/urdfs/~A" kxreus-dir name))
         (mdir (format nil "~A/robot/mjcf/~A" wkr-dir name))
         (hfile (format nil "~A/home.json" mdir)))
    (when urdf
      (kxr-train-mkdirs (format nil "~A/urdfs" kxreus-dir) udir (format nil "~A/urdf" udir) (format nil "~A/meshes" udir))
      (native-robot-to-urdf-file name :robot robot :package name :separate-names t
                                 :outfile (format nil "~A/urdf/~A.urdf" udir name)
                                 :mesh-dir (format nil "~A/meshes" udir)))
    (when mjcf
      (kxr-train-mkdirs mdir)
      (native-robot-to-mujoco-file name :robot robot :train t :outfile (format nil "~A/~A.xml" mdir name)))
    (when (and home (probe-file hfile))
      (let* ((h (kxr-json-read-file hfile))
             (old (kxr-json-number (kxr-json-get h "base_height")))
             (new (kxr-train-base-height robot h)))
        (kxr-json-set h "base_height" (cons :raw (string-trim " " (format nil "~16,6F" new))))
        (kxr-json-set h "base_height_source"
                      (format nil "kxr-train-model.l from ~A: lowest mesh vertex at z=0 in the home pose" from))
        (kxr-json-write-file h hfile)
        (format t ";; kxr-train-model: ~A base_height ~A -> ~A (~A mm)~%" name
                (string-trim " " (format nil "~16,6F" old)) (string-trim " " (format nil "~16,6F" new))
                (string-trim " " (format nil "~8,2F" (* 1000 (- new old)))))))
    (when (find-method robot :neutral) (send robot :neutral))
    name))

;; ---------------------------------------------------------------------
;; 立ち姿勢を変えた学習用ロボット (例: kxra6g を腕を地面につけずに脚だけで歩かせる)
;; ---------------------------------------------------------------------
(defun kxr-train-json-num (x) (cons :raw (string-trim " " (format nil "~16,6F" x))))
(defun kxr-train-json-strs (l) (cons :arr (mapcar #'string l)))

(defun kxr-train-limb-links (robot limb)
  "名前が limb (\"lleg\" など) で始まるリンク。最後のものが先端 (足) のリンク"
  (remove-if-not #'(lambda (l) (let ((n (string (send l :name))))
                                 (and (>= (length n) (length limb)) (string= limb (subseq n 0 (length limb))))))
                 (send robot :links)))

(defun kxr-train-sole-centre (robot limb)
  "今の姿勢で、limb の先端リンクのいちばん低い面 (足裏) の中心を、そのリンクの座標で [m]"
  (let* ((l (car (last (kxr-train-limb-links robot limb))))
         (root (car (send robot :links)))
         (lc (send (send root :worldcoords) :transformation (send l :worldcoords)))
         (vs (apply #'append (mapcar #'(lambda (f) (send f :vertices)) (link-local-faces l))))
         (zs (mapcar #'(lambda (v) (elt (send lc :transform-vector v) 2)) vs))
         (zmin (apply #'min zs))
         (sole (let (r) (mapc #'(lambda (v z) (if (< z (+ zmin 1.0)) (push v r))) vs zs) r))
         (mid #'(lambda (i) (* 0.0005 (+ (apply #'min (mapcar #'(lambda (v) (elt v i)) sole))
                                         (apply #'max (mapcar #'(lambda (v) (elt v i)) sole)))))))
    (list (funcall mid 0) (funcall mid 1) (funcall mid 2))))

(defun kxr-train-stance (name &key (from-train "kxra6g") (from (kxr-rl-model-name name from-train)) robot
                              joint-pos (support '("lleg" "rleg")) (no-ground '("larm" "rarm"))
                              (kxreus-dir *kxr-train-kxreus-dir*)
                              (wkr-dir (format nil "~A/walking-kxr-rl" kxreus-dir)))
  "学習側の名前 name で、from-train の home.json をもとに立ち姿勢を変えたロボットを作る。
  joint-pos  ((\"larm-shoulder-p\" . 度) ...) 書かない関節は 0 度
  support    接地させる手足 (support_limbs)。足裏の中心を foot_offsets に、その手足の関節だけを gait_joints に
  no-ground  地面に触れたらエピソードを終わらせる手足 (home.json の no_ground_limbs。env_cfgs.py が読む)
URDF・MJCF はモデル from から書き出し、base_height は足裏が z=0 に来る高さ。"
  (unless robot (setq robot (make-kxr-robot from :model nil :viewer nil :ri nil)))
  (kxr-train-model name :from from :robot robot :home nil)
  (let* ((src (format nil "~A/robot/mjcf/~A/home.json" wkr-dir from-train))
         (hfile (format nil "~A/robot/mjcf/~A/home.json" wkr-dir name))
         (h (kxr-json-read-file src))
         (inlimbs #'(lambda (k) (find-if #'(lambda (l) (string= l (subseq k 0 (min (length k) (length l))))) support)))
         gj (span 0.0))
    ;; 関節角: 指定がなければ 0
    (kxr-json-set h "joint_pos"
                  (cons :obj (mapcar #'(lambda (kv)
                                         (cons (car kv) (kxr-train-json-num
                                                         (deg2rad (or (cdr (assoc (car kv) joint-pos :test #'string=)) 0.0)))))
                                     (cdr (kxr-json-get h "joint_pos")))))
    (kxr-json-set h "base_quat" (cons :arr (list (cons :raw "1.0") (cons :raw "0.0") (cons :raw "0.0") (cons :raw "0.0"))))
    (kxr-json-set h "support_limbs" (kxr-train-json-strs support))
    (kxr-json-set h "expected_support" (kxr-train-json-strs support))
    (kxr-json-set h "no_ground_limbs" (kxr-train-json-strs no-ground))
    ;; 歩幅の目安は接地する手足の関節だけで
    (dolist (kv (cdr (kxr-json-get h "gait_joints")))
      (when (funcall inlimbs (car kv))
        (push kv gj)
        (setq span (max span (kxr-json-number (kxr-json-get (cdr kv) "stride_m"))))))
    (kxr-json-set h "gait_joints" (cons :obj (nreverse gj)))
    (kxr-json-set h "stride_span_m" (kxr-train-json-num span))
    ;; この姿勢での高さと足裏の中心
    (let ((bh (kxr-train-base-height robot h))
          (fo (mapcar #'(lambda (l) (cons l (cons :arr (mapcar #'kxr-train-json-num (kxr-train-sole-centre robot l))))) support)))
      (kxr-json-set h "base_height" (kxr-train-json-num bh))
      (kxr-json-set h "foot_offsets" (cons :obj fo))
      (kxr-json-set h "foot_offsets_sole_centre" (cons :obj (copy-tree fo)))
      (dolist (k '("support_load_n" "limb_reach_m"))
        (kxr-json-set h k (cons :obj (remove-if-not #'(lambda (kv) (funcall inlimbs (car kv))) (cdr (kxr-json-get h k))))))
      (kxr-json-set h "base_height_source"
                    (format nil "kxr-train-stance (kxr-train-model.l) from ~A / ~A: support ~A, no ground ~A" from-train from support no-ground))
      (kxr-train-mkdirs (format nil "~A/robot/mjcf/~A" wkr-dir name))
      (kxr-json-write-file h hfile)
      (format t ";; kxr-train-stance: ~A base_height ~A  support ~A  no-ground ~A  stride ~A~%" name
              (string-trim " " (format nil "~16,6F" bh)) support no-ground span))
    (when (find-method robot :neutral) (send robot :neutral))
    name))

(defun kxr-rl-model-name (name from-train)
  "*kxr-train-models* での from-train のモデル名"
  (or (cadr (assoc from-train *kxr-train-models* :test #'string=)) from-train))

(defun kxr-train-model-all (&optional (alist *kxr-train-models*) (stances *kxr-train-stances*))
  (dolist (p alist) (kxr-train-model (car p) :from (cadr p)))
  (dolist (p stances) (apply #'kxr-train-stance (car p) :from-train (cadr p) (cddr p))))
