;;;
;;; kxrl2s-espnow.l -- kxrl2s シリーズ (kxrl2s, kxrl2s-60x80, kxrl2s-70x100, ...) を
;;;                    EusLisp から歩かせる。2 つのシステム構成を同じ関数で試せる。
;;;
;;;  構成 A「ロボット上で実行」(:onboard)
;;;    PC(EusLisp) --USB--> pc_bridge(AtomS3/ATOM Echo) ~~ESP-NOW~~> ロボットの AtomS3
;;;    方策 (101->256->128->64->30 MLP) はロボットの AtomS3 が 50 Hz で計算する。
;;;    EusLisp は歩行指令 (vx vy wz) と立つ/止まる/座るの要求だけを 10 Hz で送る。
;;;    :via :usb にすると、ブリッジを使わずロボットの AtomS3 に USB で直接つないで同じことができる。
;;;
;;;  構成 B「PC 上で実行」(:pc)
;;;    同じ経路で、ロボットが毎制御周期 (50 Hz) 観測 (101 次元) を送り、
;;;    EusLisp がこのファイルの MLP で行動 (30 次元) を計算して返す。
;;;    サーボ出力・IMU・歩行位相・関節リミットはロボット側のまま。
;;;    PC からの返事が 100 ms 途切れるとロボットは自分の方策に戻る (安全側)。
;;;    観測に入っている関節角で、irtviewer のモデルも実機と同じ姿勢に動く。
;;;
;;;  使い方 (~/kxreus で):
;;;    $ irteusgl m5stack/atoms3_m5stickv_kxrl2s/euslisp/kxrl2s-espnow.l
;;;    ;; ブリッジ (pc_bridge を書いた AtomS3 なら /dev/ttyACM0, ATOM Echo なら /dev/ttyUSB0)
;;;    (kxrl2s-init :robot "kxrl2s-60x80" :port "/dev/ttyACM0")
;;;    (kxrl2s-status)                          ;; ブリッジ・ロボットの状態を表示
;;;    (kxrl2s-walk 0.15 0 0 :sec 5)            ;; 構成 A: 前進 5 秒 (ロボット上の方策)
;;;    (kxrl2s-walk 0.15 0 0 :sec 5 :mode :pc)  ;; 構成 B: 前進 5 秒 (PC 上の方策)
;;;    (kxrl2s-demo :mode :pc)                  ;; 前後・左右・旋回を順に (構成 B)
;;;    (kxrl2s-teleop :mode :onboard)           ;; キー入力で操縦 (w/s/a/d/q/e, 空白=停止, x=終了)
;;;    (kxrl2s-close)
;;;    ;; ブリッジなしで USB 直結 (構成 A のみ):
;;;    (kxrl2s-init :robot "kxrl2s" :port "/dev/ttyACM0" :via :usb)
;;;    ;; 実機なしで方策だけ確かめる (ゼロ観測に対する行動を表示):
;;;    (kxrl2s-policy-selftest "kxrl2s-60x80")
;;;
;;;  事前準備:
;;;    - ロボットの AtomS3 に atoms3/ のファームを書き、長押しで POLICY モードにしておく。
;;;      構成 A でロボットが歩くのは、ロボットにアップロード (または同梱) された方策。
;;;      派生 (kxrl2s-60x80 など) はスマホのページから downloadable_policies/<名前>/ の .bin を入れる。
;;;    - PC 側の AtomS3/Echo に pc_bridge/ のファームを書いておく (名前が kxrl2s で始まる
;;;      ロボットを ESP-NOW で自動的に見つけてペアリングする)。
;;;    - 構成 B の方策ファイルは downloadable_policies/<名前>/<名前>_walk_omni_*.bin
;;;      (M5 へのアップロードと同じ int16 形式)。:policy で別のファイルも指定できる。
;;;
;;;  プロトコルは ../atoms3/lib/espnow_link/kxr_espnow_proto.h と ../tools/pc_policy.py と同じ。
;;;

(defun kx-search (pat str &optional (start 0))
  "str の中で pat が最初に現れる位置 (なければ nil)"
  (let ((n (length pat)) (m (length str)))
    (do ((i start (1+ i))) ((> (+ i n) m) nil)
      (when (string= pat str :start2 i :end2 (+ i n)) (return i)))))

(defvar *kxrl2s-dir*
  (let ((p (or (and (boundp '*load-pathname*) *load-pathname*) "")))
    (if (and (stringp (namestring p)) (kx-search "euslisp/" (namestring p)))
        (subseq (namestring p) 0 (kx-search "euslisp/" (namestring p)))
      "/home/inaba/kxreus/m5stack/atoms3_m5stickv_kxrl2s/")))
(defvar *kxreus-dir* "/home/inaba/kxreus/")

;;; ------------------------------------------------------------------
;;; プロトコル定数
;;; ------------------------------------------------------------------
(defvar *pkt-obs* #x20) (defvar *pkt-act* #x21) (defvar *pkt-cmd* #x22)
(defvar *pkt-claim* #x23) (defvar *pkt-status* #x24) (defvar *pkt-telem* #x25)
(defvar *h-scan* #x90) (defvar *h-pair* #x91) (defvar *h-status* #x93) (defvar *h-exit* #x9f)
(defvar *b-status* #x80) (defvar *b-found* #x81) (defvar *b-paired* #x82) (defvar *b-log* #x83)
(defvar *kx-req* '((:free . 0) (:run . 1) (:hold . 2) (:rise . 3) (:sit . 4)))
(defvar *kx-states* #("IDLE" "RUNNING" "HOLDING" "FAULT" "HOMING" "SEQUENCE" "MOTION"))
(defvar *kx-bridge-states* #("SCANNING" "PAIRING" "LINKED" "IDLE"))
(defvar *kx-magic* (coerce (list #xc0 #\K #\X #\P #\C #\1 #xc0) string))

;;; ------------------------------------------------------------------
;;; バイト列の読み書き (EusLisp の string をバイト配列として使う)
;;; ------------------------------------------------------------------
(defun kx-u16 (s o) (logior (char s o) (ash (char s (1+ o)) 8)))
(defun kx-i16 (s o) (let ((v (kx-u16 s o))) (if (>= v 32768) (- v 65536) v)))
(defun kx-u32 (s o) (+ (kx-u16 s o) (* 65536 (kx-u16 s (+ o 2)))))
(defun kx-put-i16 (s o v)
  (let ((u (if (< v 0) (+ v 65536) v)))
    (setf (char s o) (logand u 255) (char s (1+ o)) (logand (ash u -8) 255))))
(defun kx-cstr (s o n)
  (let ((e (or (position 0 s :start o :end (min (length s) (+ o n))) (min (length s) (+ o n)))))
    (subseq s o e)))
(defun kx-mac (s o)
  (let ((hex "0123456789abcdef") (r (make-string 17)))
    (dotimes (i 6)
      (let ((b (char s (+ o i))))
        (setf (char r (* 3 i)) (char hex (ash b -4)) (char r (1+ (* 3 i))) (char hex (logand b 15)))
        (if (< i 5) (setf (char r (+ 2 (* 3 i))) #\:))))
    r))
(defun kx-byte-string (&rest bytes) (coerce bytes string))
(defun kx-getf (plist key) (cadr (member key plist)))
(defun kx-now ()
  (let ((tv (unix:gettimeofday))) (+ (car tv) (* 1e-6 (cadr tv)))))

;;; SLIP (RFC 1055): C0 で区切り、C0->DB DC、DB->DB DD
(defun kx-slip (type &optional (payload ""))
  (let ((out (list #xc0)))
    (dolist (b (cons type (coerce payload cons)))
      (cond ((= b #xc0) (push #xdb out) (push #xdc out))
            ((= b #xdb) (push #xdb out) (push #xdd out))
            (t (push b out))))
    (push #xc0 out)
    (coerce (nreverse out) string)))

(defclass kx-slip-reader :super object :slots (buf n esc))
(defmethod kx-slip-reader
  (:init () (setq buf (make-string 1024) n 0 esc nil) self)
  (:feed
   (str)
   (let (frames)
     (dotimes (i (length str))
       (let ((b (char str i)))
         (cond ((= b #xc0)
                (when (> n 0) (push (subseq buf 0 n) frames))
                (setq n 0 esc nil))
               ((>= n (length buf)) (setq n 0 esc nil))       ;; 壊れたフレームは捨てる
               (esc (setf (char buf n) (if (= b #xdc) #xc0 #xdb)) (incf n) (setq esc nil))
               ((= b #xdb) (setq esc t))
               (t (setf (char buf n) b) (incf n)))))
     (nreverse frames))))

;;; 9 バイトのホストフレーム [A5][req][vx][vy][wz][sum] (スマホのページ・policy_teleop.py と同じ)
(defun kx-host-frame (req &optional (vx 0.0) (vy 0.0) (wz 0.0) (use-imu t))
  (let ((f (make-string 9)) (sum 0))
    (setf (char f 0) #xa5)
    (setf (char f 1) (logior (cdr (assoc req *kx-req*)) (if use-imu 0 #x80)))
    (kx-put-i16 f 2 (round (* 1000 vx)))
    (kx-put-i16 f 4 (round (* 1000 vy)))
    (kx-put-i16 f 6 (round (* 1000 wz)))
    (dotimes (i 8) (incf sum (char f i)))
    (setf (char f 8) (logand sum 255))
    f))

;;; ------------------------------------------------------------------
;;; シリアルポート (stty で raw にして fd を直接読む)
;;; ------------------------------------------------------------------
(defclass kx-port :super object :slots (strm fd rbuf dev))
(defmethod kx-port
  (:init
   (devname &key (baud 500000))
   (setq dev devname)
   (setq strm (open dev :direction :io))
   (unix:system (format nil "stty -F ~A ~A raw -echo -hupcl" dev baud))
   (setq fd ((strm . instream) . fd))
   (setq rbuf (make-string 4096))
   self)
  (:read-available
   (&optional (timeout 0.0))
   ;; timeout 秒まで待って、来ているだけ読む。何も来なければ nil
   (when (select-stream (list strm) timeout)
     (let ((n (unix:uread fd rbuf (length rbuf))))
       (if (and (numberp n) (> n 0)) (subseq rbuf 0 n) nil))))
  (:write (str) (unix:write fd str (length str)))
  (:close () (close strm) (setq strm nil))
  (:dev () dev))

;;; ------------------------------------------------------------------
;;; 方策 (M5 アップロード形式 .bin: mean, inv_std (f32), 各層の w/b スケール (f32),
;;;        int16 の重み・バイアス。ELU の MLP)
;;; ------------------------------------------------------------------
(defclass kxrl2s-policy :super object :slots (path sizes mean inv ws bs obs-dim act-dim))
(defmethod kxrl2s-policy
  (:init
   (fname &key (layers '(101 256 128 64 30)))
   (setq path fname sizes layers obs-dim (car layers) act-dim (car (last layers)))
   (let* ((nl (1- (length layers))) (expect (+ (* 8 obs-dim) (* 8 nl))) buf (p 0) wsc bsc)
     (dotimes (k nl) (incf expect (* 2 (+ (* (elt layers k) (elt layers (1+ k))) (elt layers (1+ k))))))
     (setq buf (make-string expect))
     (with-open-file (f fname)
       (let ((got 0) (tmp (make-string 65536)) n)
         (while (and (< got expect) (> (setq n (unix:uread (f . fd) tmp (min 65536 (- expect got)))) 0))
           (replace buf tmp :start1 got :end2 n)
           (incf got n))
         (unless (= got expect)
           (error "~A: ~A bytes, expected ~A for layers ~A" fname got expect layers))
         (when (> (unix:uread (f . fd) tmp 1) 0)
           (error "~A: longer than ~A bytes expected for layers ~A" fname expect layers))))
     (labels ((f32 () (prog1 (sys:peek buf p :float) (incf p 4)))
              (i16 () (prog1 (sys:peek buf p :short) (incf p 2))))
       (setq mean (instantiate float-vector obs-dim) inv (instantiate float-vector obs-dim))
       (dotimes (i obs-dim) (setf (elt mean i) (f32)))
       (dotimes (i obs-dim) (setf (elt inv i) (f32)))
       (setq wsc (instantiate float-vector nl) bsc (instantiate float-vector nl))
       (dotimes (k nl) (setf (elt wsc k) (f32)))
       (dotimes (k nl) (setf (elt bsc k) (f32)))
       (setq ws nil bs nil)
       (dotimes (k nl)
         (let* ((ni (elt layers k)) (no (elt layers (1+ k)))
                (w (make-matrix no ni)) (e (array-entity w)) (b (instantiate float-vector no))
                (sw (elt wsc k)) (sb (elt bsc k)))
           (dotimes (j (* no ni)) (setf (elt e j) (* sw (i16))))
           (dotimes (j no) (setf (elt b j) (* sb (i16))))
           (push w ws) (push b bs)))
       (setq ws (nreverse ws) bs (nreverse bs))))
   self)
  (:act
   (obs)
   ;; obs: 101 次元 float-vector -> 30 次元の行動 (関節目標 = home + 0.25 * 行動)
   (let ((x (instantiate float-vector obs-dim)) (nl (length ws)))
     (dotimes (i obs-dim) (setf (elt x i) (* (- (elt obs i) (elt mean i)) (elt inv i))))
     (dotimes (k nl)
       (setq x (v+ (transform (elt ws k) x) (elt bs k)))
       (when (< k (1- nl))
         (dotimes (i (length x))
           (if (< (elt x i) 0) (setf (elt x i) (- (exp (elt x i)) 1.0))))))
     x))
  (:obs-dim () obs-dim) (:act-dim () act-dim) (:path () path))

;;; downloadable_policies/<robot>/ で一番新しい .bin (名前順で最後) を選ぶ
(defun kxrl2s-default-policy (robot)
  (let* ((dir (format nil "~Adownloadable_policies/~A/" *kxrl2s-dir* robot))
         (fs (if (probe-file dir)
                 (sort (remove-if-not #'(lambda (f) (and (> (length f) 4) (string= (subseq f (- (length f) 4)) ".bin")))
                                      (directory dir))
                       #'string<))))
    (if fs (concatenate string dir (car (last fs))) nil)))

;;; deploy_spec.json から配列を 1 つ読む (JSON パーサを使わない簡易版)
(defun kxrl2s-spec-array (robot key)
  (let ((path (format nil "~Aspec/~A/deploy_spec.json" *kxrl2s-dir* robot)))
    (unless (probe-file path)
      (setq path (format nil "~Aspec/kxrl2s/deploy_spec.json" *kxrl2s-dir*)))
    (let (s i a b)
      (setq s (with-open-file (f path)
                (let ((o (make-string-output-stream 4096)) l)
                  (while (setq l (read-line f nil nil)) (princ l o))
                  (get-output-stream-string o))))
      (setq i (kx-search (format nil "\"~A\"" key) s))
      (unless i (return-from kxrl2s-spec-array nil))
      (setq a (position #\[ s :start i) b (position #\] s :start a))
      (read-from-string (concatenate string "(" (substitute #\space #\, (subseq s (1+ a) b)) ")")))))

;;; 実機なしで方策の読み込みと計算を確かめる
(defun kxrl2s-policy-selftest (&optional (robot "kxrl2s") policy)
  (let* ((pol (instance kxrl2s-policy :init (or policy (kxrl2s-default-policy robot))))
         (obs (instantiate float-vector 101)) a t0 t1)
    (setf (elt obs 5) -1.0)                 ;; projected_gravity = (0 0 -1): まっすぐ立っている
    (setf (elt obs 6) 0.15)                 ;; command vx = 0.15 m/s
    (setf (elt obs 10) 1.0)                 ;; phase = (sin 0, cos 0)
    (setq t0 (kx-now))
    (dotimes (i 100) (setq a (send pol :act obs)))
    (setq t1 (kx-now))
    (format t ";; policy ~A~%;; obs ~A -> act ~A, ~A ms/step (EusLisp)~%;; act[0..5] = ~A~%"
            (send pol :path) (send pol :obs-dim) (send pol :act-dim) (/ (round (* 10000.0 (- t1 t0))) 1000.0)
            (subseq a 0 6))
    a))

;;; ------------------------------------------------------------------
;;; 本体: ブリッジ (:bridge) または USB 直結 (:usb) でロボットと話す
;;; ------------------------------------------------------------------
(defclass kxrl2s-espnow :super propertied-object
  :slots (port via reader robot-name policy
          bridge robot-status telem linked
          obs obs-seq n-obs n-act miss-pc
          cmd req mode last-claim last-cmd last-print last-draw
          model joints home usb-buf verbose))

(defmethod kxrl2s-espnow
  (:init
   (&key (devname "/dev/ttyACM0") ((:via v) :bridge) (baud 500000) (robot "kxrl2s")
         ((:policy pol-file)) ((:model mdl)) (scan nil) (pair nil))
   (setq via v robot-name robot reader (instance kx-slip-reader :init)
         cmd (float-vector 0 0 0) req :hold mode :onboard
         n-obs 0 n-act 0 miss-pc 0 last-claim 0 last-cmd 0 last-print 0 last-draw 0
         usb-buf "")
   (setq port (instance kx-port :init devname :baud baud))
   (unix:usleep 100000)
   (send port :read-available 0.05)              ;; 古いデータを捨てる
   (when (eq via :bridge)
     (send port :write *kx-magic*)                ;; ブリッジを FRAMED (SLIP) モードへ
     (cond (pair (send self :pair pair))
           (scan (send self :scan scan)))
     (send port :write (kx-slip *h-status*)))
   (when (setq pol-file (or pol-file (kxrl2s-default-policy robot)))
     (setq policy (instance kxrl2s-policy :init pol-file))
     (format t ";; policy ~A (obs ~A -> act ~A)~%" pol-file (send policy :obs-dim) (send policy :act-dim)))
   (setq home (coerce (kxrl2s-spec-array robot "home_joint_pos_rad") float-vector))
   (when mdl
     (setq model mdl)
     (let ((names (kxrl2s-spec-array robot "joint_names")))
       (setq joints (mapcar #'(lambda (n) (find n (send model :joint-list) :test #'string=
                                                 :key #'(lambda (j) (string-left-trim ":" (format nil "~A" (send j :name))))))
                            names))))
   self)
  ;; ---- ブリッジへの指示 ----
  (:scan (&optional (prefix "kxrl2s"))
   (send port :write (kx-slip *h-scan* (concatenate string (kx-byte-string 1) prefix))))
  (:pair (mac)
   (let ((s (make-string 6)) (l (mapcar #'(lambda (x) (read-from-string (format nil "#x~A" x)))
                                        (let ((r nil) (st 0) p)
                                          (while (setq p (position #\: mac :start st))
                                            (push (subseq mac st p) r) (setq st (1+ p)))
                                          (push (subseq mac st) r) (nreverse r)))))
     (dotimes (i 6) (setf (char s i) (elt l i)))
     (send port :write (kx-slip *h-pair* s))))
  ;; ---- ロボットへの指示 ----
  (:send-request
   (r &optional (vx 0.0) (vy 0.0) (wz 0.0))
   (let ((f (kx-host-frame r vx vy wz)))
     (if (eq via :bridge)
         (send port :write (kx-slip *pkt-cmd* f))
       (send port :write f))))
  (:claim (on)
   (when (eq via :bridge)
     (send port :write (kx-slip *pkt-claim* (kx-byte-string (if on 1 0))))))
  ;; ---- 受信 ----
  (:poll
   (&optional (timeout 0.0))
   (let ((data (send port :read-available timeout)))
     (when data
       (if (eq via :bridge)
           (dolist (f (send reader :feed data)) (send self :handle-frame f))
         (send self :handle-usb data)))
     data))
  (:handle-usb
   (data)
   ;; USB 直結ではロボットが 34 バイトのテレメトリ [5A ...] を返す
   (setq usb-buf (concatenate string usb-buf data))
   (let (p)
     (while (and (setq p (position #x5a usb-buf)) (>= (- (length usb-buf) p) 34))
       (send self :handle-telem (subseq usb-buf p (+ p 34)))
       (setq usb-buf (subseq usb-buf (+ p 34))))
     (when (> (length usb-buf) 256) (setq usb-buf ""))))
  (:handle-telem
   (f)
   (when (and (>= (length f) 34) (= (char f 0) #x5a))
     (setq telem (list :state (let ((s (char f 1))) (if (< s 7) (elt *kx-states* s) s))
                       :request (char f 2) :actor (char f 3) :step (kx-u32 f 4)
                       :loop-us (kx-u32 f 8) :overruns (kx-u32 f 12) :errors (kx-u32 f 16)
                       :host-frames (kx-u32 f 20) :peak (* 0.001 (kx-i16 f 24))
                       :vx (* 0.001 (kx-i16 f 26)) :wz (* 0.001 (kx-i16 f 28))))))
  (:handle-frame
   (f)
   (let ((ty (char f 0)) (p (subseq f 1)))
     (cond
      ((and (= ty *b-status*) (>= (length p) 9))
       (setq linked (= (char p 1) 2))
       (setq bridge (list :state (if (< (char p 1) 4) (elt *kx-bridge-states* (char p 1)) (char p 1))
                          :channel (char p 2) :robot-mac (kx-mac p 3) :robot (kx-cstr p 9 16)))
       (format t ";; bridge: ~A ch ~A robot ~A ~A~%" (kx-getf bridge :state) (kx-getf bridge :channel)
               (kx-getf bridge :robot-mac) (kx-getf bridge :robot)))
      ((and (= ty *b-found*) (>= (length p) 26))
       (format t ";; found ~A ~A ch ~A obs ~A act ~A~%" (kx-cstr p 10 16) (kx-mac p 0) (char p 6) (char p 8) (char p 9)))
      ((and (= ty *b-paired*) (>= (length p) 8))
       (setq linked (/= (char p 7) 0))
       (format t ";; pair ~A ch ~A: ~A~%" (kx-mac p 0) (char p 6) (if linked "ok" "refused (in use)")))
      ((= ty *b-log*) (format t ";; bridge: ~A~%" p))
      ((and (= ty *pkt-status*) (>= (length p) 13))
       (setq linked t)
       (setq robot-status (list :state (if (< (char p 0) 7) (elt *kx-states* (char p 0)) (char p 0))
                                :running (char p 1) :claimed (char p 2) :obs (char p 3) :act (char p 4)
                                :ok (kx-u32 p 5) :miss (kx-u32 p 9) :name (kx-cstr p 13 16))))
      ((= ty *pkt-telem*) (send self :handle-telem p))
      ((and (= ty *pkt-obs*) (>= (length p) 4))
       (let* ((seq (kx-u16 p 0)) (n (char p 3)) (o (instantiate float-vector n)))
         (dotimes (i n) (setf (elt o i) (* 0.001 (kx-i16 p (+ 4 (* 2 i))))))
         (setq obs o obs-seq seq)
         (incf n-obs)
         (when (and (eq mode :pc) policy (= n (send policy :obs-dim)))
           (send self :answer-obs seq o)))))))
  (:answer-obs
   (seq o)
   ;; 構成 B: 観測が来たらすぐ行動を返す (ロボットは 12 ms 待つ)
   (let* ((a (send policy :act o)) (n (length a)) (s (make-string (+ 4 (* 2 n)))))
     (kx-put-i16 s 0 seq)
     (setf (char s 2) 0 (char s 3) n)
     (dotimes (i n) (kx-put-i16 s (+ 4 (* 2 i)) (round (* 1000 (max -32.0 (min 32.0 (elt a i)))))))
     (send port :write (kx-slip *pkt-act* s))
     (incf n-act)))
  ;; ---- irtviewer: 観測の関節角 (home からの差) でモデルを動かす ----
  (:draw-model
   ()
   (when (and model obs (>= (length obs) 41) (boundp '*irtviewer*) *irtviewer*)
     (dotimes (i (min 30 (length joints)))
       (let ((j (elt joints i)))
         (when j (send j :joint-angle (rad2deg (+ (elt home i) (elt obs (+ 11 i))))))))
     (send *irtviewer* :draw-objects)
     (x::window-main-one)))
  ;; ---- 歩かせる ----
  (:run
   (&key ((:mode md) :onboard) (cmd-fn nil) (sec 5.0) (rise t) (rise-sec 3.0) (end :hold) (quiet nil))
   ;; cmd-fn: (lambda (経過秒)) -> #f(vx vy wz)、または nil で終了
   (when (and (eq md :pc) (null policy)) (error "構成 B (:pc) には方策ファイルが必要です (:policy)"))
   (when (and (eq md :pc) (eq via :usb))
     (error "構成 B (:pc) は ESP-NOW ブリッジ経由 (:via :bridge) のときだけ使えます"))
   (setq mode md)
   (let ((t0 (kx-now)) (tr nil) (done nil) now c (n0 n-obs) (a0 n-act))
     (when rise
       (send self :send-request :rise)
       (setq tr (kx-now))
       (unless quiet (format t ";; RISE (立ち上がり ~A 秒)~%" rise-sec))
       (while (< (- (kx-now) tr) rise-sec)
         (send self :poll 0.005)
         (when (and (eq md :pc) (> (- (kx-now) last-claim) 0.1))
           (send self :claim t) (setq last-claim (kx-now)))))
     (setq t0 (kx-now))
     (while (not done)
       (send self :poll 0.002)
       (setq now (kx-now))
       (when (and (eq md :pc) (> (- now last-claim) 0.1))
         (send self :claim t) (setq last-claim now))
       (when (> (- now last-cmd) 0.1)
         (setq c (if cmd-fn (funcall cmd-fn (- now t0))
                   (if (< (- now t0) sec) cmd nil)))
         (if c
             (progn (setq cmd c) (send self :send-request :run (elt c 0) (elt c 1) (elt c 2)))
           (setq done t))
         (setq last-cmd now))
       (when (and model (> (- now last-draw) 0.2))
         (send self :draw-model) (setq last-draw (kx-now)))
       (when (and (not quiet) (> (- now last-print) 1.0))
         (format t ";; ~A s cmd ~A | obs ~A/s act ~A/s | robot ~A | telem ~A~%"
                 (/ (round (* 10 (- now t0))) 10.0) cmd (- n-obs n0) (- n-act a0)
                 (if robot-status (list (kx-getf robot-status :state) :claimed (kx-getf robot-status :claimed)
                                        :ok (kx-getf robot-status :ok) :miss (kx-getf robot-status :miss)) "-")
                 (if telem (list (kx-getf telem :state) :vx (kx-getf telem :vx) :wz (kx-getf telem :wz)) "-"))
         (setq n0 n-obs a0 n-act last-print now)))
     (when (eq md :pc) (send self :claim nil))
     (setq mode :onboard)
     (when end (send self :send-request end))
     (dotimes (i 20) (send self :poll 0.01))
     t))
  (:walk
   (vx vy wz &rest args &key (sec 5.0) &allow-other-keys)
   (setq cmd (float-vector vx vy wz))
   (send* self :run :sec sec args))
  (:status
   ()
   (when (eq via :bridge) (send port :write (kx-slip *h-status*)))
   (send self :request-telem)
   (let ((t0 (kx-now))) (while (< (- (kx-now) t0) 0.5) (send self :poll 0.01)))
   (list :via via :port (send port :dev) :robot robot-name :bridge bridge
         :robot-status robot-status :telem telem
         :policy (if policy (send policy :path))))
  (:request-telem
   ()
   ;; HOLD を 1 回送るとロボットはテレメトリを返す (立っていればその場で止まるだけ)
   (send self :send-request :hold))
  (:close
   ()
   (send self :claim nil)
   (when (eq via :bridge) (send port :write (kx-slip *h-exit*)))  ;; ブリッジを RAW モードへ戻す
   (send port :close))
  (:policy (&optional p) (if p (setq policy (instance kxrl2s-policy :init p))) policy)
  (:obs () obs) (:telem () telem) (:robot-status () robot-status) (:bridge () bridge) (:port () port))

;;; ------------------------------------------------------------------
;;; 関数の入口
;;; ------------------------------------------------------------------
(defvar *kxrl2s* nil)
(defvar *kxrl2s-robot* nil)

(defun kxrl2s-load-model (robot)
  ;; models/<robot>.l (派生は kxrl2s-variants.l の (kxrl2s-variant-model-all) で作る)
  (let ((f (format nil "~Amodels/~A.l" *kxreus-dir* robot)))
    (when (probe-file f)
      (load f)
      (funcall (intern (string-upcase robot))))))

(defun kxrl2s-init (&key (robot "kxrl2s") (port "/dev/ttyACM0") (via :bridge) (baud 500000)
                         policy (viewer (and (fboundp 'x::window-main-one) (fboundp 'make-irtviewer)))
                         scan pair)
  "ブリッジ (via :bridge) または USB 直結 (via :usb) のポートを開く。viewer t なら irtviewer にモデルを出す。"
  (when *kxrl2s* (ignore-errors (send *kxrl2s* :close)))
  (when viewer
    (setq *kxrl2s-robot* (kxrl2s-load-model robot))
    (when *kxrl2s-robot*
      (unless (and (boundp '*irtviewer*) *irtviewer*) (make-irtviewer))
      (objects (list *kxrl2s-robot*))))
  (setq *kxrl2s* (instance kxrl2s-espnow :init :devname port :via via :baud baud :robot robot
                           :policy policy :model (if viewer *kxrl2s-robot*) :scan scan :pair pair))
  (kxrl2s-status)
  *kxrl2s*)

(defun kxrl2s-status () (let ((s (send *kxrl2s* :status))) (format t ";; ~S~%" s) s))

(defun kxrl2s-walk (vx vy wz &key (sec 5.0) (mode :onboard) (rise t))
  "構成 A (:onboard, ロボット上の方策) / 構成 B (:pc, この EusLisp の方策) で sec 秒歩く"
  (send *kxrl2s* :walk vx vy wz :sec sec :mode mode :rise rise))

(defun kxrl2s-stop () (send *kxrl2s* :send-request :hold))
(defun kxrl2s-sit () (send *kxrl2s* :send-request :sit))
(defun kxrl2s-free () (send *kxrl2s* :send-request :free))

(defvar *kxrl2s-demo*
  ;; (秒 vx vy wz) 学習した範囲 (|v|<=0.3 m/s, |wz|<=0.3 rad/s) の内側
  '((2.0 0 0 0) (4.0 0.15 0 0) (4.0 -0.15 0 0) (4.0 0 0.15 0) (4.0 0 -0.15 0)
    (4.0 0 0 0.25) (4.0 0 0 -0.25) (2.0 0 0 0)))

(defun kxrl2s-demo (&key (mode :onboard) (plan *kxrl2s-demo*))
  "前進・後退・左右・旋回を順に。mode :onboard = 構成 A, :pc = 構成 B"
  (let ((ends (let ((s 0)) (mapcar #'(lambda (p) (incf s (car p))) plan))))
    (send *kxrl2s* :run :mode mode
          :cmd-fn #'(lambda (tm)
                      (let ((i (position-if #'(lambda (e) (< tm e)) ends)))
                        (if i (let ((p (elt plan i))) (float-vector (elt p 1) (elt p 2) (elt p 3))) nil))))))

(defun kxrl2s-teleop (&key (mode :onboard) (v 0.15) (w 0.25))
  "端末からキー + Enter で操縦: w 前 / s 後 / a 左 / d 右 / q 左旋回 / e 右旋回 / 空白 止まる / x 終わる"
  (let ((c (float-vector 0 0 0)) (quit nil))
    (format t ";; teleop (~A): w/s/a/d/q/e + Enter, 空行=止まる, x=終わる~%" mode)
    (send *kxrl2s* :run :mode mode :quiet t
          :cmd-fn #'(lambda (tm)
                      (when (select-stream (list *standard-input*) 0.0)
                        (let ((l (read-line *standard-input* nil "x")))
                          (setq c (cond ((string= l "w") (float-vector v 0 0))
                                        ((string= l "s") (float-vector (- v) 0 0))
                                        ((string= l "a") (float-vector 0 v 0))
                                        ((string= l "d") (float-vector 0 (- v) 0))
                                        ((string= l "q") (float-vector 0 0 w))
                                        ((string= l "e") (float-vector 0 0 (- w)))
                                        ((string= l "x") (setq quit t) c)
                                        (t (float-vector 0 0 0))))
                          (format t ";; cmd ~A~%" c)))
                      (if quit nil c)))))

(defun kxrl2s-close () (when *kxrl2s* (send *kxrl2s* :close) (setq *kxrl2s* nil)))

(format t ";; kxrl2s-espnow.l: (kxrl2s-init :robot \"kxrl2s-60x80\" :port \"/dev/ttyACM0\") -> (kxrl2s-walk 0.15 0 0 :mode :pc)~%")
