;;;
;;; kxr-rl.l -- EusLisp から walking-kxr-rl の強化学習を回す
;;;
;;; irteusgl で kxreus のロボットモデルを触りながら、そのまま
;;;   1. 学習用モデル (URDF・MJCF・home.json) を作る              kxr-rl-prepare
;;;   2. GPU マシンの空きを見る                                  kxr-rl-status
;;;   3. 学習を始める (gpu-ledger に記録)                         kxr-rl-train
;;;   4. 途中経過を見る (反復数・報酬・残り時間)                   kxr-rl-progress / kxr-rl-curve
;;;   5. 途中のチェックポイントを MuJoCo で歩かせて関節軌道を取る   kxr-rl-eval
;;;   6. その軌道を irtviewer で再生する・動画にする               kxr-rl-play
;;;   7. 追加学習を指定する                                       kxr-rl-finetune
;;; までを行う。学習そのもの (PyTorch・mjlab・rsl_rl) は GPU マシンの walking-kxr-rl (Python) が行い、
;;; このファイルは ssh・rsync でそれを動かす。
;;;
;;; 使い方の例 (docs/kxr_rl_eus/README.md も参照):
;;;   (load "kxr-rl.l")
;;;   (kxr-rl-status)                                       ;; 全マシンの GPU の空き
;;;   (kxr-rl-prepare "kxrl4t" :from "kxrl4t-c" :host :hatori)
;;;   (kxr-rl-train "l4t-a" "kxrl4t" :host :hatori :iterations 1500)
;;;   (kxr-rl-progress "l4t-a")
;;;   (kxr-rl-eval "l4t-a")                                 ;; 最新のチェックポイントで
;;;   (kxr-rl-play "l4t-a")                                 ;; irtviewer で再生
;;;   (kxr-rl-finetune "l4t-a" "l4t-b" :iterations 500 :env '(("KXR_OMNI_RANGE" . "0.5")))
;;;
(load (format nil "~A/kxreus/kxr-train-model.l" (unix:getenv "HOME")))

;; ---------------------------------------------------------------------
;; マシン
;;   :ssh 接続先  :jump 踏み台  :base ホームからの作業ディレクトリ (walking-kxr-rl と kxreus_assets を置く)
;;   :gpus 使ってよい GPU  :ledger gpu-ledger があるか  :env ssh 先で先に設定する環境変数
;; ---------------------------------------------------------------------
(defparameter *kxr-rl-hosts*
  '((:hatori :ssh "hatori" :base "kxr_wireless_sim" :gpus (0) :ledger t)
    ;; ina-24 の GPU1 は他の人の学習に使っているので使わない
    (:ina24 :ssh "inaba@10.50.244.119" :jump "hatori" :base "kxr_wireless_sim" :gpus (0) :ledger t)
    (:spark1 :ssh "mi@spark1" :base "kxr_alt_sim" :gpus (0) :ledger nil :env "LC_ALL=C.UTF-8")
    (:spark2 :ssh "mi@spark2" :base "kxr_alt_sim" :gpus (0) :ledger nil :env "LC_ALL=C.UTF-8")))

;; gpu-ledger の依頼元の名前 (環境変数 KXR_RL_BY で変えられる)
(defvar *kxr-rl-by* (or (unix:getenv "KXR_RL_BY") "u2004-eus"))
;; 手元の結果置き場: <dir>/<job>/ に評価の JSON・動画、<dir>/jobs.l にジョブの一覧
(defvar *kxr-rl-dir* (format nil "~A/kxreus/rl" (unix:getenv "HOME")))
(defvar *kxr-rl-jobs* nil) ;; ((id . plist) ...)

(defun kxr-rl-host (key)
  (or (cdr (assoc key *kxr-rl-hosts*)) (error "kxr-rl: unknown host ~A (see *kxr-rl-hosts*)" key)))
(defun kxr-rl-hget (key prop) (cadr (member prop (kxr-rl-host key))))

;; ---------------------------------------------------------------------
;; 文字列とシェル
;; ---------------------------------------------------------------------
(defun kxr-rl-sq (s)
  "シェルの '...' に入れられるようにする"
  (let (cs)
    (dotimes (i (length s))
      (let ((c (elt s i)))
        (if (= c #\') (dolist (x (coerce "'\\''" cons)) (push x cs)) (push c cs))))
    (concatenate string "'" (coerce (nreverse cs) string) "'")))

(defun kxr-rl-search (sub str &optional (start 0))
  (let ((n (length sub)) (m (length str)))
    (do ((i start (1+ i))) ((> (+ i n) m) nil)
      (if (string= sub (subseq str i (+ i n))) (return i)))))

(defun kxr-rl-last-pos (ch str)
  "str の中で最後の文字 ch の位置 (この EusLisp の position には :from-end が無い)"
  (let ((i (1- (length str))))
    (while (and (>= i 0) (not (= (elt str i) ch))) (decf i))
    (if (>= i 0) i nil)))

(defun kxr-rl-split (str)
  (let (out cur)
    (dotimes (i (length str))
      (let ((c (elt str i)))
        (if (member c '(#\space #\tab))
            (when cur (push (coerce (nreverse cur) string) out) (setq cur nil))
          (push c cur))))
    (when cur (push (coerce (nreverse cur) string) out))
    (nreverse out)))

(defun kxr-rl-strip-ansi (str)
  (let (cs (i 0) (n (length str)))
    (while (< i n)
      (if (= (elt str i) 27)
          (progn (while (and (< i n) (not (= (elt str i) #\m))) (incf i)) (incf i))
        (progn (push (elt str i) cs) (incf i))))
    (coerce (nreverse cs) string)))

(defun kxr-rl-sh (cmd)
  "シェルのコマンドを実行し、出力を行のリストで返す"
  (let ((s (piped-fork cmd)) l lines)
    (while (setq l (read-line s nil nil)) (push l lines))
    (close s)
    (nreverse lines)))

(defun kxr-rl-ssh-cmd (host)
  (let ((j (kxr-rl-hget host :jump)))
    (format nil "ssh -o BatchMode=yes -o ConnectTimeout=10 ~A~A"
            (if j (format nil "-J ~A " j) "") (kxr-rl-hget host :ssh))))

(defun kxr-rl-ssh (host cmd)
  "host で cmd を実行し、出力の行のリストを返す (ssh 先の作業ディレクトリは ~/<base>)"
  (let ((env (kxr-rl-hget host :env)))
    (remove-if #'(lambda (l) (kxr-rl-search "setlocale" l))
               (kxr-rl-sh (format nil "~A ~A 2>&1" (kxr-rl-ssh-cmd host)
                                  (kxr-rl-sq (format nil "~Acd ~~/~A && ~A" (if env (format nil "export ~A; " env) "")
                                                     (kxr-rl-hget host :base) cmd)))))))

(defun kxr-rl-rsync (host from to &key (to-host t))
  "to-host が t なら手元の from を host の ~/<base>/<to> へ、nil なら host の ~/<base>/<from> を手元の to へ"
  (let* ((j (kxr-rl-hget host :jump))
         (e (format nil "ssh -o BatchMode=yes~A" (if j (format nil " -J ~A" j) "")))
         (r (format nil "~A:~A/" (kxr-rl-hget host :ssh) (kxr-rl-hget host :base))))
    (unix:system (if to-host (format nil "rsync -a -e '~A' ~A ~A~A" e from r to)
                   (format nil "rsync -a -e '~A' ~A~A ~A" e r from to)))))

(defun kxr-rl-print-lines (lines) (dolist (l lines) (format t "~A~%" l)) nil)

;; ---------------------------------------------------------------------
;; ジョブの記録
;; ---------------------------------------------------------------------
(defun kxr-rl-job (id)
  (or (cdr (assoc id *kxr-rl-jobs* :test #'string=)) (error "kxr-rl: unknown job ~A" id)))
(defun kxr-rl-jget (id prop) (cadr (member prop (kxr-rl-job id))))
(defun kxr-rl-jset (id prop val)
  (let ((p (kxr-rl-job id)))
    (if (member prop p) (setf (cadr (member prop p)) val) (nconc p (list prop val)))
    (kxr-rl-save-jobs) val))

(defun kxr-rl-save-jobs ()
  (unless (probe-file *kxr-rl-dir*) (unix:mkdir *kxr-rl-dir*))
  ;; ほかの irteusgl が書き足したジョブを消さないよう、ファイルにしかないジョブを残す
  (let ((f (format nil "~A/jobs.l" *kxr-rl-dir*)) (mine *kxr-rl-jobs*))
    (when (probe-file f)
      (load f)
      (dolist (j *kxr-rl-jobs*)
        (unless (assoc (car j) mine :test #'equal) (setq mine (append mine (list j))))))
    (setq *kxr-rl-jobs* mine))
  (with-open-file (f (format nil "~A/jobs.l" *kxr-rl-dir*) :direction :output :if-exists :supersede)
    (format f ";; kxr-rl.l のジョブの記録 (kxr-rl-save-jobs が書く)~%(setq *kxr-rl-jobs* '~S)~%" *kxr-rl-jobs*)))

(defun kxr-rl-load-jobs ()
  (let ((f (format nil "~A/jobs.l" *kxr-rl-dir*)))
    (when (probe-file f) (load f))
    (mapcar #'car *kxr-rl-jobs*)))
(kxr-rl-load-jobs)

(defun kxr-rl-jobs ()
  "ジョブの一覧を表示する"
  (dolist (j *kxr-rl-jobs*)
    (let ((p (cdr j)))
      (format t "~12A ~14A ~8A ~6A ~5A it ~A~A~%" (car j) (getf-plist p :robot) (getf-plist p :host)
              (getf-plist p :preset) (getf-plist p :iterations) (or (getf-plist p :state) "")
              (if (getf-plist p :resume-from) (format nil "  (from ~A)" (getf-plist p :resume-from)) ""))))
  (length *kxr-rl-jobs*))
(defun getf-plist (p k) (cadr (member k p)))

;; ---------------------------------------------------------------------
;; 1. 学習用モデル
;; ---------------------------------------------------------------------
(defun kxr-rl-prepare (name &key (from name) host (generate t))
  "学習側の名前 name で、モデル from の URDF・MJCF・home.json を作り (kxr-train-model.l)、
host を与えればそこへ送る"
  (when generate
    (let ((st (assoc name *kxr-train-stances* :test #'string=)))
      (if st (apply #'kxr-train-stance name :from-train (cadr st) (cddr st))  ;; 立ち姿勢を変えたロボット
        (kxr-train-model name :from from))))
  (when host (kxr-rl-push name host))
  name)

(defun kxr-rl-push-code (host &key (files '("kxr_rl/env_cfgs.py")) (dry-run nil))
  "手元の walking-kxr-rl の Python (files) を host へ送る。送る前に違いを表示し、前のものは .bak に残す"
  (dolist (f files)
    (let ((local (format nil "~A/walking-kxr-rl/~A" *kxr-train-kxreus-dir* f)))
      (kxr-rl-rsync host local (format nil "walking-kxr-rl/~A.new" f))
      (dolist (l (kxr-rl-ssh host (format nil "diff walking-kxr-rl/~A walking-kxr-rl/~A.new | head -40" f f)))
        (format t ";;   ~A~%" l))
      (if dry-run (kxr-rl-ssh host (format nil "rm -f walking-kxr-rl/~A.new" f))
        (kxr-rl-ssh host (format nil "cp walking-kxr-rl/~A walking-kxr-rl/~A.bak && mv walking-kxr-rl/~A.new walking-kxr-rl/~A" f f f f)))
      (format t ";; kxr-rl-push-code: ~A -> ~A~A~%" f host (if dry-run " (dry run)" "")))))

(defun kxr-rl-push (name host)
  "urdfs/<name> と walking-kxr-rl/robot/mjcf/<name> を host へ送る (古いメッシュは消す)"
  (kxr-rl-ssh host (format nil "mkdir -p kxreus_assets/urdfs walking-kxr-rl/robot/mjcf; rm -rf kxreus_assets/urdfs/~A walking-kxr-rl/robot/mjcf/~A/assets" name name))
  (kxr-rl-rsync host (format nil "~A/urdfs/~A" *kxr-train-kxreus-dir* name) "kxreus_assets/urdfs/")
  (kxr-rl-rsync host (format nil "~A/walking-kxr-rl/robot/mjcf/~A" *kxr-train-kxreus-dir* name) "walking-kxr-rl/robot/mjcf/")
  (format t ";; kxr-rl-push: ~A -> ~A~%" name host)
  name)

;; ---------------------------------------------------------------------
;; 2. マシンの空き
;; ---------------------------------------------------------------------
(defun kxr-rl-gpu-busy (host gpu)
  "GPU が使用中なら、その説明の行を返す"
  (if (kxr-rl-hget host :ledger)
      (let ((l (find-if #'(lambda (x) (kxr-rl-search (format nil "GPU~A:" gpu) x)) (kxr-rl-ssh host "~/bin/gpu-ledger status"))))
        (if (and l (kxr-rl-search "使用中" l)) l))
    (let* ((l (car (kxr-rl-ssh host (format nil "nvidia-smi -i ~A --query-gpu=utilization.gpu --format=csv,noheader,nounits" gpu))))
           (u (and l (read-from-string l))))
      (if (and (numberp u) (> u 20)) (format nil "GPU~A: utilization ~A%" gpu u)))))

(defun kxr-rl-status (&optional (hosts (mapcar #'car *kxr-rl-hosts*)))
  "マシンごとの GPU の様子 (gpu-ledger status または nvidia-smi)"
  (dolist (h (if (listp hosts) hosts (list hosts)))
    (format t "== ~A~%" h)
    (kxr-rl-print-lines
     (if (kxr-rl-hget h :ledger) (kxr-rl-ssh h "~/bin/gpu-ledger status")
       (kxr-rl-ssh h "nvidia-smi --query-gpu=index,utilization.gpu,memory.used,memory.total --format=csv,noheader; ps -eo pid,etime,args | grep -E '[t]rain.py|[o]mni_eval' | cut -c1-150"))))
  nil)

(defun kxr-rl-ledger (host &optional (days 7))
  "gpu-ledger の jobs と report"
  (kxr-rl-print-lines (kxr-rl-ssh host (format nil "~~/bin/gpu-ledger jobs | tail -8; ~~/bin/gpu-ledger report --days ~A" days))))

;; ---------------------------------------------------------------------
;; 3. 学習
;; ---------------------------------------------------------------------
(defun kxr-rl-env-string (env)
  (let ((s ""))
    (dolist (kv env) (setq s (format nil "~A ~A=~A" s (car kv) (cdr kv))))
    s))

(defun kxr-rl-jobdir (id) (format nil "kxrrl/~A" id))

(defun kxr-rl-write-script (id path lines)
  (with-open-file (f path :direction :output :if-exists :supersede)
    (format f "#!/bin/bash~%# kxr-rl.l job ~A~%" id)
    (dolist (l lines) (format f "~A~%" l))))

(defun kxr-rl-train (id robot &key (host :hatori) (gpu (car (kxr-rl-hget host :gpus))) (preset "walk")
                        (iterations 1500) (num-envs 4096) env resume-run resume-ckpt resume-from
                        (note "") force)
  "ジョブ id として robot の学習を host で始める。host に :max-envs があれば num-envs をそこまでに抑える。
  preset: walk (平地) / rough (地形)。env: ((\"KXR_...\" . \"値\") ...) を学習の環境変数に足す。
  resume-run・resume-ckpt: host の logs/rsl_rl/<robot>_<preset>/ にある学習から続ける (kxr-rl-finetune が使う)。
  GPU が使用中なら、force を与えない限り始めない。"
  (when (assoc id *kxr-rl-jobs* :test #'string=) (error "kxr-rl-train: job ~A already exists" id))
  (let ((mx (kxr-rl-hget host :max-envs))) (when (and mx (> num-envs mx)) (setq num-envs mx)))
  (unless (member gpu (kxr-rl-hget host :gpus)) (error "kxr-rl-train: GPU~A of ~A is not in *kxr-rl-hosts*" gpu host))
  (let ((busy (kxr-rl-gpu-busy host gpu)))
    (when (and busy (not force))
      (format t ";; kxr-rl-train: ~A GPU~A is busy, not started (use :force t only if that is agreed):~%;;   ~A~%" host gpu busy)
      (return-from kxr-rl-train nil)))
  (let* ((jd (kxr-rl-jobdir id)) (base (kxr-rl-hget host :base))
         (e (format nil "~A_~A" robot preset))
         (local (format nil "/tmp/kxr-rl-~A.sh" id))
         (res (if resume-run (format nil " --agent.resume True --agent.load-run ~A --agent.load-checkpoint ~A" resume-run resume-ckpt) ""))
         (lines
          (list (format nil "cd ~~/~A/walking-kxr-rl" base)
                (format nil "export PATH=$HOME/.local/bin:$PATH KXREUS_ROOT=$HOME/~A/kxreus_assets WANDB_MODE=disabled MUJOCO_GL=egl CUDA_VISIBLE_DEVICES=~A KXR_OMNI_RANGE=0.3 KXR_EXTRA_ROBOTS=~A~A"
                        base gpu robot (kxr-rl-env-string env))
                (format nil "J=$HOME/~A/~A; echo RUNNING > $J/state; date '+START %F %T' > $J/train.log" base jd)
                (format nil "uv run train.py ~A ~A --num-envs ~A --iterations ~A --run-name ~A~A >> $J/train.log 2>&1" robot preset num-envs iterations id res)
                "echo \"train exit=$?\" >> $J/train.log"
                (format nil "D=$(ls -d logs/rsl_rl/~A/*_~A | tail -1); C=$(ls $D/model_*.pt | sort -V | tail -1)" e id)
                "echo \"CKPT $D $C\" >> $J/train.log; date '+END %F %T' >> $J/train.log; echo DONE > $J/state")))
    (kxr-rl-write-script id local lines)
    (kxr-rl-ssh host (format nil "mkdir -p ~A" jd))
    (kxr-rl-rsync host local (format nil "~A/train.sh" jd))
    (let* ((n (format nil "~A: ~A ~A ~A it~A~A" id robot preset iterations
                      (if resume-from (format nil " from ~A" resume-from) "") (if (string= note "") "" (format nil ", ~A" note))))
           (cmd (if (kxr-rl-hget host :ledger)
                    (format nil "~~/bin/gpu-ledger run --by ~A --gpu ~A --note ~A -- bash ~A/train.sh"
                            *kxr-rl-by* gpu (kxr-rl-sq (format nil "kxr-rl.l ~A" n)) jd)
                  (format nil "bash ~A/train.sh" jd))))
      ;; ( ... &) で ssh から切り離す (そうしないと ssh が学習の終わりまで戻らない)
      (kxr-rl-ssh host (format nil "(nohup ~A > ~A/nohup.log 2>&1 < /dev/null &); sleep 1; echo started" cmd jd)))
    (push (cons id (list :robot robot :host host :gpu gpu :preset preset :iterations iterations :num-envs num-envs
                         :env env :resume-from resume-from :resume-run resume-run :resume-ckpt resume-ckpt
                         :state "RUNNING" :started (car (kxr-rl-sh "date '+%F %T'"))))
          *kxr-rl-jobs*)
    (kxr-rl-save-jobs)
    (format t ";; kxr-rl-train: ~A started on ~A GPU~A (~A ~A, ~A it)~%" id host gpu robot preset iterations)
    id))

;; ---------------------------------------------------------------------
;; 4. 途中経過
;; ---------------------------------------------------------------------
(defun kxr-rl-log-tail (id &optional (bytes 20000))
  (mapcar #'kxr-rl-strip-ansi
          (kxr-rl-ssh (kxr-rl-jget id :host) (format nil "cat ~A/state 2>/dev/null; tail -c ~A ~A/train.log" (kxr-rl-jobdir id) bytes (kxr-rl-jobdir id)))))

(defun kxr-rl-field (lines key)
  "ログの 'key: 値' の最後の値 (文字列)"
  (let (v)
    (dolist (l lines)
      (let ((i (kxr-rl-search (format nil "~A:" key) l)))
        (when i (setq v (string-trim " " (subseq l (+ i (length key) 1)))))))
    v))

(defun kxr-rl-progress (id &key (print t))
  "反復数・報酬・エピソード長・残り時間 (plist で返す)"
  (let* ((ls (kxr-rl-log-tail id))
         (state (car ls))
         (itl (let (x) (dolist (l ls) (if (kxr-rl-search "Learning iteration" l) (setq x l))) x))
         (it (and itl (kxr-rl-split (subseq itl (+ (kxr-rl-search "iteration" itl) 9)))))
         (ab (and it (car it)))
         (slash (and ab (position #\/ ab)))
         (a (and slash (read-from-string (subseq ab 0 slash))))
         (b (and slash (read-from-string (subseq ab (1+ slash)))))
         (ct (kxr-rl-field ls "Collection time")) (lt (kxr-rl-field ls "Learning time"))
         (per (and ct lt (+ (read-from-string (string-right-trim "s" ct)) (read-from-string (string-right-trim "s" lt)))))
         (rew (kxr-rl-field ls "Mean reward")) (len (kxr-rl-field ls "Mean episode length"))
         (ck (let (x) (dolist (l ls) (if (kxr-rl-search "CKPT " l) (setq x l))) x))
         (p (list :state state :iteration a :last b :reward rew :episode-length len
                  :eta-min (and a b per (round (/ (* (- b a) per) 60.0))) :ckpt ck)))
    (when (and ck (string= state "DONE"))
      (let ((w (kxr-rl-split ck)))
        (when (>= (length w) 3)
          (kxr-rl-jset id :run-dir (elt w 1)) (kxr-rl-jset id :last-ckpt (elt w 2)))))
    (kxr-rl-jset id :state state)
    (when print
      (format t ";; ~A [~A] it ~A/~A  reward ~A  episode ~A  ETA ~A min~%" id state a b rew len (getf-plist p :eta-min)))
    p))

(defun kxr-rl-curve (id &key (fields '("Mean reward" "Mean episode length" "Episode_Reward/track_linear_velocity")))
  "学習曲線: ((反復 値...) ...) を返し、手元の <*kxr-rl-dir*>/<id>/curve.csv にも書く"
  (let* ((jd (kxr-rl-jobdir id))
         (ls (mapcar #'kxr-rl-strip-ansi
                     (kxr-rl-ssh (kxr-rl-jget id :host)
                                 (format nil "grep -a -E 'Learning iteration|~A' ~A/train.log"
                                         (let ((s "")) (dolist (f fields) (setq s (if (string= s "") f (format nil "~A|~A" s f)))) s) jd))))
         rows cur (dir (format nil "~A/~A" *kxr-rl-dir* id)))
    (dolist (l ls)
      (if (kxr-rl-search "Learning iteration" l)
          (progn (when cur (push (reverse cur) rows))
                 (let ((ab (car (kxr-rl-split (subseq l (+ (kxr-rl-search "iteration" l) 9))))))
                   (setq cur (list (read-from-string (subseq ab 0 (position #\/ ab)))))))
        (let ((i (position #\: l)))
          (when (and cur i) (push (read-from-string (subseq l (1+ i))) cur)))))
    (when cur (push (reverse cur) rows))
    (setq rows (nreverse rows))
    (unless (probe-file *kxr-rl-dir*) (unix:mkdir *kxr-rl-dir*))
    (unless (probe-file dir) (unix:mkdir dir))
    (with-open-file (f (format nil "~A/curve.csv" dir) :direction :output :if-exists :supersede)
      (format f "iteration")
      (dolist (x fields) (format f ",~A" x)) (terpri f)
      (dolist (r rows) (format f "~A" (car r)) (dolist (v (cdr r)) (format f ",~A" v)) (terpri f)))
    rows))

(defun kxr-rl-checkpoints (id)
  "host にあるチェックポイント (model_*.pt) のパス (kxr-rl-adopt したジョブはそのファイル)"
  (if (kxr-rl-jget id :checkpoint) (list (kxr-rl-jget id :checkpoint))
  (kxr-rl-ssh (kxr-rl-jget id :host)
              (format nil "ls walking-kxr-rl/logs/rsl_rl/~A_~A/*_~A/model_*.pt | sort -V"
                      (kxr-rl-jget id :robot) (kxr-rl-jget id :preset) id))))

(defun kxr-rl-adopt (id robot checkpoint &key (host :ina24) (preset "walk") env (note ""))
  "kxr-rl.l の外で学習したチェックポイント (host の ~/<base> からのパス) をジョブ id として登録する。
そのあとは kxr-rl-eval・kxr-rl-play・kxr-rl-finetune がほかのジョブと同じように使える"
  (setq *kxr-rl-jobs* (remove id *kxr-rl-jobs* :key #'car :test #'string=))
  (push (cons id (list :robot robot :host host :gpu (car (kxr-rl-hget host :gpus)) :preset preset :iterations 0
                       :num-envs 4096 :env env :checkpoint checkpoint :state "DONE" :note note))
        *kxr-rl-jobs*)
  (kxr-rl-save-jobs)
  id)

(defun kxr-rl-wait (id &key (interval 300) (timeout (* 24 3600)))
  "学習が終わるまで interval 秒ごとに途中経過を表示して待つ"
  (let ((t0 (unix:getpid)) (el 0) p)
    (while (and (< el timeout) (not (equal (getf-plist (setq p (kxr-rl-progress id)) :state) "DONE")))
      (unix:sleep interval) (incf el interval))
    p))

;; ---------------------------------------------------------------------
;; 5. 評価 (MuJoCo で歩かせて関節軌道・動画・数値を取る)
;; ---------------------------------------------------------------------
(defun kxr-rl-eval (id &key checkpoint (tag nil) terrain (difficulty 0.8) (video t) (selfcol nil) eval-host force)
  "ジョブ id のチェックポイント (省略時は最新) を host の omni_eval.py で評価し、
<*kxr-rl-dir*>/<id>/<tag>_qpos.json・<tag>.mp4・<tag>.json を手元に持ってくる。
terrain: nil (平地) / \"stairs_up\" \"stairs_down\" \"slope_up\" \"rough\"。返り値は qpos JSON の手元のパス。
eval-host: 学習中で GPU が使用中のときは、空いている別のマシン (例 :spark1) を与えると、
  チェックポイントを手元経由でそこへコピーして評価する (そのマシンへ kxr-rl-push も行う)。
force: GPU が使用中でも gpu-ledger の --force で実行する (使う前に GPU の持ち主の了承を得ること)"
  (let* ((host0 (kxr-rl-jget id :host)) (host (or eval-host host0))
         (robot (kxr-rl-jget id :robot)) (jd (kxr-rl-jobdir id))
         (ck0 (or checkpoint (car (last (kxr-rl-checkpoints id)))))
         (ck (if (eq host host0) (format nil "~~/~A/~A" (kxr-rl-hget host :base) ck0)
               (let* ((nm (subseq ck0 (1+ (kxr-rl-last-pos #\/ ck0))))
                      (tmp (format nil "/tmp/kxr-rl-ck-~A" id)))
                 (unix:system (format nil "rm -rf ~A; mkdir -p ~A" tmp tmp))
                 (kxr-rl-rsync host0 ck0 (format nil "~A/" tmp) :to-host nil)
                 (kxr-rl-push robot host)
                 (kxr-rl-ssh host (format nil "mkdir -p ~A/ck" jd))
                 (kxr-rl-rsync host (format nil "~A/~A" tmp nm) (format nil "~A/ck/" jd))
                 (format nil "~~/~A/~A/ck/~A" (kxr-rl-hget host :base) jd nm))))
         (cname (let ((i (kxr-rl-last-pos #\/ ck))) (subseq ck (if i (1+ i) 0) (- (length ck) 3))))
         (gpu (car (kxr-rl-hget host :gpus))) (busy (kxr-rl-gpu-busy host gpu))
         (tag (or tag (format nil "~A~A" cname (if terrain (format nil "_~A" terrain) ""))))
         (base (kxr-rl-hget host :base))
         (tr (if terrain (format nil " --task-mode rough --terrain ~A --difficulty ~A" terrain difficulty) ""))
         (local (format nil "/tmp/kxr-rl-~A-eval.sh" id))
         (dir (format nil "~A/~A" *kxr-rl-dir* id))
         (env (kxr-rl-env-string (kxr-rl-jget id :env))))
    (kxr-rl-write-script id local
      (list (format nil "cd ~~/~A/walking-kxr-rl" base)
            (format nil "export PATH=$HOME/.local/bin:$PATH KXREUS_ROOT=$HOME/~A/kxreus_assets WANDB_MODE=disabled MUJOCO_GL=egl CUDA_VISIBLE_DEVICES=~A KXR_OMNI_RANGE=0.3 KXR_EXTRA_ROBOTS=~A~A"
                    base gpu robot env)
            (format nil "E=$HOME/~A/~A/eval; mkdir -p $E" base jd)
            (format nil "uv run tools/omni_eval.py --robot ~A --checkpoint ~A~A --num-envs 16 --json $E/~A.json > $E/~A.log 2>&1" robot ck tr tag tag)
            (if video
                (format nil "uv run tools/omni_eval.py --robot ~A --checkpoint ~A~A --video $E/~A.mp4 --label ~A --width 640 --height 480 --fps 25 --qpos-out $E/~A_qpos.json >> $E/~A.log 2>&1"
                        robot ck tr tag (kxr-rl-sq (format nil "~A ~A" id tag)) tag tag)
              "true")
            (if selfcol (format nil "uv run tools/omni_eval_selfcol.py --robot ~A --checkpoint ~A --num-envs 16 --json $E/~A_selfcol.json >> $E/~A.log 2>&1" robot ck tag tag) "true")
            (format nil "[ -f $E/~A.json ] && echo EVALDONE" tag)))
    (when (and busy (not force))
      (format t ";; kxr-rl-eval: ~A GPU~A is busy, not evaluated. Give :eval-host <a free host> (or :force t if agreed):~%;;   ~A~%" host gpu busy)
      (return-from kxr-rl-eval nil))
    (kxr-rl-ssh host (format nil "mkdir -p ~A" jd))
    (kxr-rl-rsync host local (format nil "~A/eval.sh" jd))
    (format t ";; kxr-rl-eval: ~A ~A on ~A ...~%" id tag host)
    (let ((out (kxr-rl-ssh host (if (kxr-rl-hget host :ledger)
                                    (format nil "~~/bin/gpu-ledger run --by ~A --gpu ~A~A --note ~A -- bash ~A/eval.sh 2>&1 | tail -3"
                                            *kxr-rl-by* gpu (if force " --force" "") (kxr-rl-sq (format nil "kxr-rl.l eval ~A ~A" id tag)) jd)
                                  (format nil "bash ~A/eval.sh 2>&1 | tail -3" jd)))))
      (unless (find "EVALDONE" out :test #'string=)
        (format t ";; kxr-rl-eval: failed~%") (kxr-rl-print-lines out)
        (return-from kxr-rl-eval nil)))
    (unless (probe-file *kxr-rl-dir*) (unix:mkdir *kxr-rl-dir*))
    (unless (probe-file dir) (unix:mkdir dir))
    (kxr-rl-rsync host (format nil "~A/eval/~A*" jd tag) (format nil "~A/" dir) :to-host nil)
    (kxr-rl-summary (format nil "~A/~A.json" dir tag))
    (format nil "~A/~A_qpos.json" dir tag)))

(defun kxr-rl-summary (json)
  "omni_eval.py の JSON から、指令ごとの達成速度と転倒率を表示する"
  (when (probe-file json)
    (let* ((d (kxr-json-read-file json)) (segs (kxr-json-get d "segments")) (fall (kxr-json-get d "fall_rate_any")))
      (dolist (s (cdr segs))
        (format t ";;   ~14A achieved ~A~%" (kxr-json-get s "segment")
                (mapcar #'(lambda (v) (string-trim " " (format nil "~6,3F" (kxr-json-number v))))
                        (cdr (kxr-json-get s "achieved_mean")))))
      (when fall (format t ";;   fall rate ~A~%" (cdr fall))))))

;; ---------------------------------------------------------------------
;; 6. irtviewer で再生
;; ---------------------------------------------------------------------
(defun kxr-rl-read-qpos (file)
  "omni_eval.py --qpos-out の JSON -> (joints fps frames)。frames は (ラベル pos[m] quat q[rad]) のリスト"
  (let* ((d (kxr-json-read-file file))
         (num #'(lambda (a) (coerce (mapcar #'kxr-json-number (cdr a)) float-vector)))
         (joints (mapcar #'(lambda (n) (let ((i (kxr-rl-last-pos #\/ n))) (if i (subseq n (1+ i)) n)))
                         (cdr (kxr-json-get d "joints"))))
         frames)
    (dolist (f (cdr (kxr-json-get d "frames")))
      (push (list (kxr-json-get f "seg") (funcall num (kxr-json-get f "pos"))
                  (funcall num (kxr-json-get f "quat")) (funcall num (kxr-json-get f "q")))
            frames))
    (list joints (kxr-json-number (kxr-json-get d "fps")) (nreverse frames))))

(defvar *kxr-rl-floor* nil)
(defun kxr-rl-floor (&optional (n 40) (tile 100.0))
  (unless *kxr-rl-floor*
    (dotimes (i n)
      (dotimes (j n)
        (let ((c (make-cube tile tile 2)))
          (send c :locate (float-vector (* tile (- i (/ n 2))) (* tile (- j (/ n 2))) -1))
          (send c :set-color (if (evenp (+ i j)) #f(0.80 0.82 0.86) #f(0.90 0.92 0.95)))
          (push c *kxr-rl-floor*)))))
  *kxr-rl-floor*)

(defvar *kxr-rl-robots* nil) ;; ((モデル名 . robot) ...)
(defun kxr-rl-robot (model)
  (or (cdr (assoc model *kxr-rl-robots* :test #'string=))
      (let ((r (make-kxr-robot model :viewer nil :ri nil))) (push (cons model r) *kxr-rl-robots*) r)))

(defun kxr-rl-model-of (robot)
  (or (cadr (assoc robot *kxr-train-models* :test #'string=))
      (let ((st (assoc robot *kxr-train-stances* :test #'string=))) (if st (kxr-rl-model-of (cadr st))))
      robot))

(defun kxr-rl-play (src &key model (speed 1.0) (step 1) record (size 640) (lra 135) (uda 22) (dist 1500.0) (follow t))
  "src: ジョブ id (最後に kxr-rl-eval した平地の軌道) か qpos JSON のパス。
EusLisp のモデル (model 省略時は学習側の名前に対応する *kxr-train-models* のモデル) で irtviewer に再生する。
record: ディレクトリを与えると連番画像と動画 <record>.mp4 を書く。"
  (let* ((file (if (probe-file src) src
                 (or (car (last (kxr-rl-sh (format nil "ls -tr ~A/~A/*_qpos.json 2>/dev/null" *kxr-rl-dir* src))))
                     (error "kxr-rl-play: no qpos JSON for ~A (run kxr-rl-eval first)" src))))
         (robot (if (probe-file src) nil (kxr-rl-jget src :robot)))
         (model (or model (kxr-rl-model-of robot)))
         (qp (kxr-rl-read-qpos file))
         (r (kxr-rl-robot model))
         (js (mapcar #'(lambda (n) (find n (send r :joint-list)
                                         :key #'(lambda (j) (string-downcase (string (send j :name)))) :test #'string=))
                     (car qp)))
         (k 0) (dt (/ 1.0 (* speed (cadr qp)))))
    (format t ";; kxr-rl-play: ~A on ~A (~A frames, joints ~A/~A)~%" file model (length (caddr qp))
            (count-if #'identity js) (length js))
    (if record
        (progn (unless (probe-file record) (unix:mkdir record))
               ;; 録画は窓なしの irtviewer で (窓のある viewer の画像は xvfb などでは黒くなる)
               (setq *irtviewer* (make-irtviewer-no-window :width size :height (round (* size 0.75)))))
      (unless (and (boundp '*irtviewer*) *irtviewer*) (make-irtviewer :width size :height (round (* size 0.75)))))
    (send *irtviewer* :change-background #f(0.97 0.98 1.0))
    (objects (cons r (kxr-rl-floor)))
    (send *irtviewer* :draw-origin nil) (send *irtviewer* :draw-floor nil)
    (dolist (fr (caddr qp))
      (when (= (mod k step) 0)
        (send r :newcoords (make-coords :pos (scale 1000.0 (elt fr 1)) :rot (quaternion2matrix (elt fr 2))))
        (dotimes (i (length js)) (if (elt js i) (send (elt js i) :joint-angle (rad2deg (elt (elt fr 3) i)))))
        (send r :worldcoords)
        (when follow
          (let* ((c (send (car (send r :links)) :worldpos))
                 (th (deg2rad lra)) (ph (deg2rad uda))
                 (eye (v+ c (scale dist (float-vector (* (cos ph) (cos th)) (* (cos ph) (sin th)) (sin ph))))))
            (send *irtviewer* :viewer :viewing :look eye c)))
        (send *irtviewer* :draw-objects)
        (if record
            (progn
              (if (= k 0) (send *irtviewer* :draw-objects))
              (image::write-image-file (format nil "~A/f~A.ppm" record (let ((s (format nil "0000~A" (/ k step)))) (subseq s (- (length s) 5))))
                                       (send *irtviewer* :viewer :viewsurface :getglimage)))
          (progn (x::window-main-one) (unix:usleep (round (* 1e6 dt step))))))
      (incf k))
    (when record
      (unix:system (format nil "ffmpeg -loglevel error -y -framerate ~A -i ~A/f%05d.ppm -pix_fmt yuv420p -vf 'scale=trunc(iw/2)*2:trunc(ih/2)*2' ~A.mp4"
                           (round (/ (* speed (cadr qp)) step)) record (string-right-trim "/" record)))
      (format t ";; kxr-rl-play: wrote ~A.mp4~%" (string-right-trim "/" record)))
    k))

;; ---------------------------------------------------------------------
;; 7. 追加学習
;; ---------------------------------------------------------------------
(defun kxr-rl-finetune (from-id id &key (iterations 500) env (env-mode :add) host checkpoint preset (note "") force)
  "ジョブ from-id の最後 (または checkpoint) から、ジョブ id として追加学習する。
env は from-id の環境変数に足す (env-mode :replace で置き換え)。preset を変えると (walk -> rough など)
host の logs/rsl_rl/<robot>_<新 preset>/ に学習をコピーしてから続ける。
host を変えるときは、学習のディレクトリを手元経由でコピーする。"
  (let* ((p (kxr-rl-progress from-id :print nil))
         (h0 (kxr-rl-jget from-id :host)) (h (or host h0))
         (robot (kxr-rl-jget from-id :robot))
         (pre0 (kxr-rl-jget from-id :preset)) (pre (or preset pre0))
         (ck (or checkpoint (car (last (kxr-rl-checkpoints from-id)))))
         (rundir (subseq ck 0 (kxr-rl-search "/model_" ck)))
         (run (let ((i (kxr-rl-last-pos #\/ rundir))) (subseq rundir (1+ i))))
         (ckname (subseq ck (1+ (kxr-rl-last-pos #\/ ck))))
         (env2 (if (eq env-mode :replace) env
                 (append (remove-if #'(lambda (kv) (assoc (car kv) env :test #'string=)) (kxr-rl-jget from-id :env)) env))))
    (cond
     ((not (eq h h0))
      (let ((tmp (format nil "/tmp/kxr-rl-run-~A" run)))
        (unix:system (format nil "rm -rf ~A; mkdir -p ~A" tmp tmp))
        (kxr-rl-rsync h0 (format nil "walking-kxr-rl/~A/~A" (subseq rundir (kxr-rl-search "logs/" rundir)) ckname) (format nil "~A/" tmp) :to-host nil)
        (kxr-rl-ssh h (format nil "mkdir -p walking-kxr-rl/logs/rsl_rl/~A_~A/~A" robot pre run))
        (kxr-rl-rsync h (format nil "~A/~A" tmp ckname) (format nil "walking-kxr-rl/logs/rsl_rl/~A_~A/~A/" robot pre run))))
     ((not (string= pre pre0))
      (kxr-rl-ssh h (format nil "mkdir -p walking-kxr-rl/logs/rsl_rl/~A_~A/~A && cp ~A walking-kxr-rl/logs/rsl_rl/~A_~A/~A/" robot pre run ck robot pre run))))
    (kxr-rl-train id robot :host h :preset pre :iterations iterations :env env2 :num-envs (kxr-rl-jget from-id :num-envs)
                  :resume-run run :resume-ckpt ckname :resume-from from-id :note note :force force)))

;; ---------------------------------------------------------------------
;; 方策の保存 (policies/<robot>/<name>/)
;; ---------------------------------------------------------------------
(defvar *kxr-rl-policies-dir* (format nil "~A/kxreus/policies" (unix:getenv "HOME")))
;; 機種ごとの M5 ファーム (downloadable_policies/<robot>/ に .bin と manifest.json を足す先)
(defparameter *kxr-rl-firmware-dirs*
  '(("kxrl4t" "m5stack/m5stickc_m5stickv_kxrms") ("kxrl4d" "m5stack/m5stickc_m5stickv_kxrms")
    ("kxrl6" "m5stack/m5stickc_m5stickv_kxrms") ("kxrl2g" "m5stack/atoms3_m5stickv_kxrms")
    ("kxrl2s" "m5stack/atoms3_m5stickv_kxrl2s") ("kxrl2s-60x80" "m5stack/atoms3_m5stickv_kxrl2s")
    ("kxrl2s-70x100" "m5stack/atoms3_m5stickv_kxrl2s") ("kxrl2s-50x80" "m5stack/atoms3_m5stickv_kxrl2s")
    ("kxrl2s-40x80" "m5stack/atoms3_m5stickv_kxrl2s") ("kxrl2s-50x60" "m5stack/atoms3_m5stickv_kxrl2s")
    ("kxrl2s-40x50" "m5stack/atoms3_m5stickv_kxrl2s")))

(defun kxr-rl-lastn (l n) (nthcdr (max 0 (- (length l) n)) l))

;; params/env.yaml から、方策の周期・観測と指令の遅れ・サーボのモデルを meta.json の "control" に書き足す
;; (env.yaml には !!python タグがあるので yaml では読まず、正規表現で拾う)
(defun kxr-rl-meta-control (dst)
  (unix:system (format nil "python3 - ~A <<'PYEOF'
import json, re, sys
d = sys.argv[1]; y = open(d + '/params/env.yaml').read()
num = lambda k: [float(v) for v in re.findall(r'^\\s*' + k + r':\\s*([-0-9.eE]+)\\s*$', y, re.M)]
dt = (num('timestep') or [None])[0]; dec = (num('decimation') or [None])[0]
lag = num('delay_max_lag') or [0]; lagmin = num('delay_min_lag') or [0]
c = {'sim_dt_s': dt, 'decimation': int(dec) if dec else None,
     'control_dt_s': round(dt * dec, 6) if dt and dec else None,
     'control_hz': round(1.0 / (dt * dec), 3) if dt and dec else None,
     'obs_delay_steps': [int(min(lagmin)), int(max(lag))],
     'action_delay_steps': [0, 0],
     'actuator': {k: (num(k) or [None])[0] for k in ('stiffness', 'damping', 'effort_limit', 'armature')},
     'note': 'control_hz = 1 / (sim_dt * decimation). Delays are in control steps; [0, 0] = trained without latency. The M5 .bin holds only the normaliser and weights: the firmware runs it at its own POLICY_*_CONTROL_HZ (policy_spec_*.h), which must match control_hz.'}
p = d + '/meta.json'; m = json.load(open(p)); m['control'] = c
json.dump(m, open(p, 'w'), ensure_ascii=False, indent=2); open(p, 'a').write('\\n')
print(';; control:', c['control_hz'], 'Hz, obs delay', c['obs_delay_steps'], 'steps')
PYEOF" dst)))

(defun kxr-rl-json-str (s)
  (let ((o (make-string-output-stream)))
    (dotimes (i (length s))
      (let ((c (elt s i)))
        (cond ((= c #\") (format o "\\\"")) ((= c #\\) (format o "\\\\"))
              ((= c 10) (format o "\\n")) (t (write-byte c o)))))
    (format nil "\"~A\"" (get-output-stream-string o))))

(defun kxr-rl-archive (name &key job host checkpoint robot (mode "walk") (note "") eval-files
                            (export-host :spark1) (firmware t) (manifest-name name))
  "学習した方策を policies/<robot>/<name>/ に保存する: 追加学習を続けられる .pt、学習の設定 params/、
policy.onnx (export-host で .pt から書き出す)、M5 用の .bin (int16)、評価の json、meta.json。
firmware が t なら、機種の M5 ファームの downloadable_policies/<robot>/ に .bin を置き manifest.json に足す。
job を渡すと host・robot・最後のチェックポイントをそこから取る (checkpoint で途中のものも選べる)。
追加学習は (kxr-rl-finetune-archived \"<robot>/<name>\" id :host h) で、ここから始められる。"
  (let* ((h (or host (kxr-rl-jget job :host)))
         (robot (or robot (kxr-rl-jget job :robot)))
         (ck (or checkpoint (car (last (kxr-rl-checkpoints job)))))
         (rundir (subseq ck 0 (kxr-rl-last-pos #\/ ck)))
         (ckname (subseq ck (1+ (kxr-rl-last-pos #\/ ck))))
         (dst (format nil "~A/~A/~A" *kxr-rl-policies-dir* robot name))
         (bin (format nil "~A/~A_~A.bin" dst robot name))
         (xdir (format nil "kxrrl/export"))
         (fw (cadr (assoc robot *kxr-rl-firmware-dirs* :test #'string=))))
    (unix:system (format nil "mkdir -p ~A" dst))
    (format t ";; kxr-rl-archive: ~A ~A:~A -> ~A~%" name h ck dst)
    (kxr-rl-rsync h ck (format nil "~A/" dst) :to-host nil)
    (kxr-rl-rsync h (format nil "~A/params" rundir) (format nil "~A/" dst) :to-host nil)
    ;; .pt -> policy.onnx (mjlab の書き出しをそのまま使う)
    (kxr-rl-prepare robot :host export-host :generate nil)
    (kxr-rl-ssh export-host (format nil "mkdir -p ~A" xdir))
    (kxr-rl-rsync export-host (format nil "~A/~A" dst ckname) (format nil "~A/~A_~A.pt" xdir robot name))
    (kxr-rl-print-lines
     (kxr-rl-lastn (kxr-rl-ssh export-host
                       (format nil "cd walking-kxr-rl && export PATH=$HOME/.local/bin:$PATH MUJOCO_GL=egl KXREUS_ROOT=$HOME/~A/kxreus_assets KXR_EXTRA_ROBOTS=~A && uv run tools/export_onnx_from_pt.py ~A ~A ../~A/~A_~A.pt ../~A/~A_~A.onnx 2>&1 | tail -2"
                               (kxr-rl-hget export-host :base) robot robot mode xdir robot name xdir robot name)) 2))
    (kxr-rl-rsync export-host (format nil "~A/~A_~A.onnx" xdir robot name) (format nil "~A/policy.onnx" dst) :to-host nil)
    ;; policy.onnx -> M5 用 .bin (int16)
    (kxr-rl-print-lines
     (kxr-rl-lastn (kxr-rl-sh (format nil "cd ~A && walking-kxr-rl/.venv/bin/python m5stack/atoms3_m5stickv_kxrl2s/tools/export_policy_upload.py --onnx ~A/policy.onnx --out ~A 2>&1 | tail -2"
                              *kxr-train-kxreus-dir* dst bin)) 2))
    (dolist (f eval-files) (unix:system (format nil "cp ~A ~A/ 2>/dev/null" f dst)))
    ;; meta.json
    (with-open-file (o (format nil "~A/meta.json" dst) :direction :output :if-exists :supersede)
      (format o "{~%  \"name\": ~A,~%  \"robot\": ~A,~%  \"model\": ~A,~%  \"mode\": ~A,~%  \"checkpoint\": ~A,~%  \"host\": ~A,~%  \"run\": ~A,~%  \"job\": ~A,~%  \"env\": {~A},~%  \"resume_from\": ~A,~%  \"archived\": ~A,~%  \"note\": ~A~%}~%"
              (kxr-rl-json-str name) (kxr-rl-json-str robot) (kxr-rl-json-str (or (kxr-rl-model-of robot) robot))
              (kxr-rl-json-str mode) (kxr-rl-json-str ckname) (kxr-rl-json-str (string-downcase (string h)))
              (kxr-rl-json-str rundir) (kxr-rl-json-str (or job ""))
              (let ((ss (mapcar #'(lambda (kv) (format nil "~A: ~A" (kxr-rl-json-str (car kv)) (kxr-rl-json-str (cdr kv)))) (and job (kxr-rl-jget job :env)))))
                (if ss (reduce #'(lambda (x y) (concatenate string x ", " y)) ss) ""))
              (kxr-rl-json-str (or (and job (kxr-rl-jget job :resume-from)) ""))
              (kxr-rl-json-str (car (kxr-rl-sh "date '+%F %T'"))) (kxr-rl-json-str note)))
    (kxr-rl-meta-control dst)
    ;; M5 ファームの downloadable_policies へ
    (when (and firmware fw (probe-file bin))
      (let* ((dd (format nil "~A/~A/downloadable_policies/~A" *kxr-train-kxreus-dir* fw robot)))
        (unix:system (format nil "mkdir -p ~A && cp ~A ~A/" dd bin dd))
        (unix:system (format nil "python3 - ~A ~A ~A ~A ~A <<'PYEOF'
import json, os, sys
d, f, n, note = sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4]
p = os.path.join(d, 'manifest.json')
m = json.load(open(p)) if os.path.exists(p) else []
m = [e for e in m if e.get('file') != f]
hz = json.load(open(os.path.join(os.path.dirname(os.path.abspath(sys.argv[5])), 'meta.json'))).get('control', {}).get('control_hz')
m.insert(0, {'name': n[:16], 'file': f, 'control_hz': hz, 'note': note})
json.dump(m, open(p, 'w'), ensure_ascii=False, indent=2); open(p, 'a').write('\\n')
PYEOF" dd (subseq bin (1+ (kxr-rl-last-pos #\/ bin))) (kxr-rl-sq manifest-name) (kxr-rl-sq note) bin))
        (format t ";; kxr-rl-archive: ~A -> ~A/~%" (subseq bin (1+ (kxr-rl-last-pos #\/ bin))) dd)))
    (kxr-rl-print-lines (kxr-rl-sh (format nil "ls -la ~A | tail -n +4" dst)))
    dst))

(defun kxr-rl-finetune-archived (rname id &key host (iterations 500) env (preset "walk") (note "") force)
  "policies/<rname>/ (例 \"kxrl4t/kxrl4t-c-bp1\") に保存した .pt から、ジョブ id として host で追加学習する"
  (let* ((dir (format nil "~A/~A" *kxr-rl-policies-dir* rname))
         (robot (subseq rname 0 (position #\/ rname)))
         (pt (car (kxr-rl-sh (format nil "ls ~A/model_*.pt | head -1" dir))))
         (ckname (subseq pt (1+ (kxr-rl-last-pos #\/ pt))))
         (run (format nil "archived-~A" (substitute #\- #\/ rname))))
    (kxr-rl-prepare robot :host host :generate nil)
    (kxr-rl-ssh host (format nil "mkdir -p walking-kxr-rl/logs/rsl_rl/~A_~A/~A" robot preset run))
    (kxr-rl-rsync host pt (format nil "walking-kxr-rl/logs/rsl_rl/~A_~A/~A/" robot preset run))
    (kxr-rl-train id robot :host host :preset preset :iterations iterations :env env
                  :resume-run run :resume-ckpt ckname :resume-from rname :note note :force force)))

;; ---------------------------------------------------------------------
;; スライド
;; ---------------------------------------------------------------------
(defun kxr-rl-deck (&optional (dir (format nil "~A/docs/kxr_rl_eus" *kxr-train-kxreus-dir*)))
  "docs/kxr_rl_eus/build_deck.js で pptx を作る (動画は pptx-video-sync で一斉再生にする)"
  (kxr-rl-print-lines (kxr-rl-sh (format nil "cd ~A && ./build.sh 2>&1 | tail -5" dir))))

(format t ";; kxr-rl.l: (kxr-rl-status) (kxr-rl-prepare name :from model :host h) (kxr-rl-train id robot :host h) (kxr-rl-progress id)~%;;   (kxr-rl-eval id) (kxr-rl-play id) (kxr-rl-finetune from-id id) (kxr-rl-jobs)  jobs: ~A~%" (mapcar #'car *kxr-rl-jobs*))
