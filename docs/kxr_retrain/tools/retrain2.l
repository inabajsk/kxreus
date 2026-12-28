;;; docs/kxr_retrain/tools/retrain2.l : 全 12 機種を、保存してある方策から、新しい体のモデル
;;;   (EusLisp の body から作った部品ごとの凸包) で学習し直して良くする（2026-12-28）
;;;   1. 平地 bf-<r>: 保存した方策から、速さの範囲 0.3 -> 0.4、エネルギー・腕の振り・膝の曲げすぎ・
;;;      動きの急な変化に罰を足して追加学習。学習の後、範囲 0.3 (前と同じ指令) と 0.4 で評価
;;;   2. 地形 A+B (ts_any.sh, TAG=bbAB): 上り・下りを見分けて歩き方を移す。kxrl2s 系は rough-bp1 から、
;;;      ほかの 5 機種は 1 の平地の方策から。同じ罰を入れる
;;;   irteusgl kxr-rl.l docs/kxr_retrain/tools/retrain2.l '(ovn-host :hatori)'   ホストごとに 1 つ
(defvar *ovn-knobs* (list (cons "KXR_ENERGY_W" "0.02") (cons "KXR_ARM_VEL_W" "0.05") (cons "KXR_KNEE_W" "2.0") (cons "KXR_SMOOTH_SCALE" "2.0")
                          (cons "KXR_SELFCOL_W" "0.5") (cons "KXR_TERM_SCALE" "10")))   ;; 2 行目: 08:20 から（転んで終わるのが得にならないように）
(defvar *ovn-knobs-str* "KXR_ENERGY_W=0.02 KXR_ARM_VEL_W=0.05 KXR_KNEE_W=2.0 KXR_SMOOTH_SCALE=2.0 KXR_SELFCOL_W=0.5 KXR_TERM_SCALE=10")
(defvar *ovn-base* (list (cons "KXR_SELFCOL_DEPTH" "0.001") (cons "KXR_OMNI_RANGE" "0.4") (cons "KXR_NJMAX" "3000")))
(defvar *ovn-l2s-env* (append *ovn-base* *ovn-knobs* (list (cons "KXR_FOOT_SITE" "centre") (cons "KXR_FEET_GAP_W" "0") (cons "KXR_STRIDE_W" "2.0") (cons "KXR_STRIDE_SIGMA" "0.03"))))
(defvar *ovn-omni-env* (append *ovn-base* *ovn-knobs*))
(defvar *ovn-a6g-env* (append *ovn-base* *ovn-knobs* (list (cons "KXR_FEET_GAP_W" "0") (cons "KXR_STRIDE_W" "2.0") (cons "KXR_STRIDE_MAX" "0.03") (cons "KXR_PROGRESS_W" "1.0"))))
(nconc (assoc :hatori *kxr-rl-hosts*) (list :max-envs 2048))
;; (job-id robot archived-policy iterations env eval-kind)  /  (:ts robot from)  from = :rough (kxrl2s の rough-bp1) か平地の job-id
(defvar *ovn-queue*
  (list (list :hatori
              (list "bf-l2s-50x60" "kxrl2s-50x60" "kxrl2s-50x60/alt-bp1" 2000 *ovn-l2s-env* "l2s")
              (list "bf-l2s-50x80" "kxrl2s-50x80" "kxrl2s-50x80/alt-bp1" 2000 *ovn-l2s-env* "l2s")
              (list "bf-l4d" "kxrl4d" "kxrl4d/omni-bp1" 1500 *ovn-omni-env* "omni")
              (list "bf-l2s-40x50" "kxrl2s-40x50" "kxrl2s-40x50/alt-bp1" 2000 *ovn-l2s-env* "l2s")
              (list :ts "kxrl2s-50x60" :rough) (list :ts "kxrl4d" "bf-l4d") (list :ts "kxrl2s-40x50" :rough) (list :ts "kxrl2s-40x80" :rough))
        (list :ina24
              (list "bf-l2s" "kxrl2s" "kxrl2s/alt-bp1" 2000 *ovn-l2s-env* "l2s")
              (list "bf-l2s-70x100" "kxrl2s-70x100" "kxrl2s-70x100/alt-bp1" 2000 *ovn-l2s-env* "l2s")
              (list "bf-l2s-60x80" "kxrl2s-60x80" "kxrl2s-60x80/alt-bp1" 2000 *ovn-l2s-env* "l2s")
              (list "bf-a6g-leg" "kxra6g-leg" "kxra6g-leg/leg-v1" 1500 *ovn-a6g-env* "a6g")
              (list :ts "kxrl2s" :rough) (list :ts "kxra6g-leg" "bf-a6g-leg") (list :ts "kxrl2s-60x80" :rough) (list :ts "kxrl2s-50x80" :rough))
        (list :spark1
              (list "bf-l6" "kxrl6" "kxrl6/omni-bp1" 1500 *ovn-omni-env* "omni")
              (list "bf-l2s-40x80" "kxrl2s-40x80" "kxrl2s-40x80/alt-bp1" 2000 *ovn-l2s-env* "l2s")
              (list :ts "kxrl6" "bf-l6") (list :ts "kxrl2s-70x100" :rough))
        (list :spark2
              (list "bf-l2g" "kxrl2g" "kxrl2g/omni-bp1" 1500 *ovn-omni-env* "omni")
              (list "bf-l4t" "kxrl4t" "kxrl4t/omni-bp1" 1500 (append (list (cons "KXR_OMNI_STD" "0.08") (cons "KXR_PROGRESS_W" "1.0")) *ovn-omni-env*) "omni")
              (list :ts "kxrl2g" "bf-l2g") (list :ts "kxrl4t" "bf-l4t"))))

(defun ovn-log (fmt &rest args)
  "docs/kxr_retrain/data/retrain.log に「月-日 時:分:秒 host 内容」で書く（スライドの時間の図に使う）"
  (let ((s (apply #'format nil fmt args)))
    (format t ";; ovn ~A ~A~%" (car (kxr-rl-sh "date +%H:%M")) s)
    (kxr-rl-sh (format nil "echo \"$(date '+%m-%d %H:%M:%S') ~A\" >> ~A/docs/kxr_retrain/data/retrain.log" s *kxr-train-kxreus-dir*))))

(defun ovn-home (host) (if (member host '(:spark1 :spark2)) "/home/mi" "/home/inaba"))
(defun ovn-wait-free (host) (while (kxr-rl-gpu-busy host 0) (unix:sleep 120)))
(defun ovn-run (host note cmd)
  "host の GPU0 で cmd を動かして終わるのを待つ (gpu-ledger のある host は台帳に書く)"
  (kxr-rl-ssh host (if (kxr-rl-hget host :ledger)
                       (format nil "~~/bin/gpu-ledger run --by u2004-claude --gpu 0 --note ~A -- bash -c ~A" (kxr-rl-sq note) (kxr-rl-sq cmd))
                     cmd)))

(defun ovn-push-tools ()
  (dolist (h '(:hatori :ina24 :spark1 :spark2))
    (kxr-rl-push-code h :files (list "kxr_rl/env_cfgs.py" "kxr_rl/rewards.py"))
    (kxr-rl-rsync h (format nil "~A/docs/kxr_retrain/tools/ts_any.sh" *kxr-train-kxreus-dir*) "ts_any.sh")
    (kxr-rl-rsync h (format nil "~A/docs/kxr_retrain/tools/before_eval.sh" *kxr-train-kxreus-dir*) "eval_any.sh")
    (ovn-log "~A tools pushed (rewards: energy, arm_vel, knee_overbend, smooth)" h)))

(defun ovn-flat (host j)
  (let* ((id (elt j 0)) (robot (elt j 1)) (from (elt j 2)) (base (kxr-rl-hget host :base)) ck lst)
    (ovn-wait-free host)
    (kxr-rl-finetune-archived from id :host host :iterations (elt j 3) :env (elt j 4)
                              :note (format nil "body-based part hulls, faster (range 0.4), energy/arm/knee/smooth penalties, from ~A" from))
    (ovn-log "~A ~A started" host id)
    (unix:sleep 120)
    (kxr-rl-wait id :interval 180)
    (unix:sleep 30)
    (setq ck (car (last (kxr-rl-checkpoints id))))
    (ovn-log "~A ~A trained ~A" host id ck)
    ;; 学習の後の平地の評価: 範囲 0.3 (前と同じ指令) と 0.4
    (setq lst (format nil "~A/~A/after/list_~A" (ovn-home host) base id))
    (kxr-rl-ssh host (format nil "mkdir -p after; echo '~A ~A/~A/~A ~A flat' > ~A" robot (ovn-home host) base ck (elt j 5) lst))  ;; kxr-rl-ssh は ~/<base> で動く
    (ovn-run host (format nil "kxr-retrain eval ~A flat" id)
             (format nil "cd ~~/~A && BASE=~A OUT=after LABEL=after RANGE=0.3 bash eval_any.sh ~A > after/~A_eval.log 2>&1; BASE=~A OUT=after LABEL=after RANGE=0.4 SUF=_r04 bash eval_any.sh ~A >> after/~A_eval.log 2>&1" base base lst id base lst id))
    (ovn-log "~A ~A evaluated" host id)))

(defun ovn-eval-flat (host id robot kind)
  "学習の終わった平地のジョブ id を、範囲 0.3 と 0.4 で評価する"
  (let* ((base (kxr-rl-hget host :base)) (ck (car (last (kxr-rl-checkpoints id))))
         (lst (format nil "~A/~A/after/list_~A" (ovn-home host) base id)))
    (ovn-wait-free host)
    (kxr-rl-ssh host (format nil "mkdir -p after; echo '~A ~A/~A/~A ~A flat' > ~A" robot (ovn-home host) base ck kind lst))
    (ovn-run host (format nil "kxr-retrain eval ~A flat" id)
             (format nil "BASE=~A OUT=after LABEL=after RANGE=0.3 bash eval_any.sh ~A > after/~A_eval.log 2>&1; BASE=~A OUT=after LABEL=after RANGE=0.4 SUF=_r04 bash eval_any.sh ~A >> after/~A_eval.log 2>&1" base lst id base lst id))
    (ovn-log "~A ~A evaluated" host id)))

(defun ovn-ts (host robot from)
  (let* ((base (kxr-rl-hget host :base)) (home (ovn-home host))
         (src (cond ((and (stringp from) (eql (elt from 0) #\/)) from)  ;; チェックポイントのパスを直接
                    ((eq from :rough) (format nil "~A/~A/walking-kxr-rl/logs/rsl_rl/~A_rough/m2rough2-src/model_9997.pt" home base robot))
                    (t (format nil "~A/~A/~A" home base (car (last (kxr-rl-checkpoints from))))))))
    (ovn-wait-free host)
    (ovn-log "~A terrain-AB ~A started from ~A" host robot (cond ((eq from :rough) "rough-bp1") ((eql (elt from 0) #\/) "rough-bp1 (copy)") (t from)))
    (ovn-run host (format nil "kxr-retrain ~A A+B terrain + energy/arm/knee/smooth, 3000 it" robot)
             (format nil "cd ~~/~A && TAG=bbAB ~A~A KNOBS='~A' bash ts_any.sh ~A ~A ~A 3000 > alt/~A_bbAB.out 2>&1"
                     base (if (kxr-rl-hget host :max-envs) (format nil "NENV=~A " (kxr-rl-hget host :max-envs)) "")
                     (if (or (eq from :rough) (eql (elt (string from) 0) #\/)) "TERR=l2s" "TERR=") *ovn-knobs-str* robot base src robot))
    (ovn-log "~A terrain-AB ~A evaluated" host robot)))

(defun ovn-wait-remote (host pat)
  "host で pgrep -f pat が見つかる間待つ"
  (while (kxr-rl-ssh host (format nil "pgrep -f '~A' >/dev/null && echo y" pat)) (unix:sleep 300)))

(defun ovn-last-ckpt (host robot tag)
  "host の terrain-AB のジョブ (robot, tag) のいちばん新しいチェックポイントの絶対パス"
  (car (last (kxr-rl-ssh host (format nil "ls -d $PWD/walking-kxr-rl/logs/rsl_rl/~A_rough/*_~A-~A/model_*.pt | sort -V | tail -1" robot robot tag)))))

(defun ovn-ts2 (host robot src tag &key (env "") (note ""))
  "ovn-ts の、TAG と追加の環境変数を指定できるもの (src はチェックポイントの絶対パス、TERR=l2s)"
  (let ((base (kxr-rl-hget host :base)))
    (ovn-wait-free host)
    (ovn-log "~A terrain-AB ~A (~A) started from ~A ~A" host robot tag src note)
    (ovn-run host (format nil "kxr-retrain ~A A+B terrain ~A, 3000 it" robot tag)
             (format nil "cd ~~/~A && TAG=~A ~A~A TERR=l2s KNOBS='~A' bash ts_any.sh ~A ~A ~A 3000 > alt/~A_~A.out 2>&1"
                     base tag (if (kxr-rl-hget host :max-envs) (format nil "NENV=~A " (kxr-rl-hget host :max-envs)) "")
                     env *ovn-knobs-str* robot base src robot tag))
    (ovn-log "~A terrain-AB ~A (~A) evaluated" host robot tag)))

(defun ovn-jobs (host jobs)
  "キューの代わりに jobs を順に (つながらなかったホストの残りや、やり直しを回す)"
  (ovn-log "~A start ~A" host (mapcar #'(lambda (j) (case (car j) (:ts (format nil "ts-~A" (cadr j))) (:eval (format nil "eval-~A" (cadr j))) (:wait "wait") (t (car j)))) jobs))
  (dolist (j jobs)
    (case (car j)
      (:ts (ovn-ts host (cadr j) (caddr j)))
      (:eval (apply #'ovn-eval-flat host (cdr j)))
      (:wait (while (kxr-rl-sh (format nil "pgrep -f '~A' >/dev/null && echo y" (cadr j))) (unix:sleep 120)))
      (t (ovn-flat host j))))
  (ovn-log "~A all done" host))

(defun ovn-host (host)
  (ovn-log "~A start" host)
  (dolist (j (cdr (assoc host *ovn-queue*)))
    (if (eq (car j) :ts) (ovn-ts host (cadr j) (caddr j)) (ovn-flat host j)))
  (ovn-log "~A all done" host))
