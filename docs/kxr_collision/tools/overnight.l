;;; docs/kxr_collision/tools/overnight.l : 部品ごとの当たり判定で全 12 機種の歩行を追加学習する（2026-12-27 夜）
;;;   irteusgl kxr-rl.l overnight.l '(ovn-host :hatori)'   ホストごとに 1 つずつ動かす
;;;   その host のリンクごとの当たり判定での仕事が終わってから始める（ovn-wait-start）。
(defvar *ovn-l2s-env* (list (cons "KXR_OMNI_RANGE" "0.3") (cons "KXR_FOOT_SITE" "centre") (cons "KXR_FEET_GAP_W" "0")
                            (cons "KXR_STRIDE_W" "2.0") (cons "KXR_STRIDE_SIGMA" "0.03") (cons "KXR_NJMAX" "3000")))
(defvar *ovn-omni-env* (list (cons "KXR_OMNI_RANGE" "0.3") (cons "KXR_NJMAX" "3000")))
;; (job-id  archived-policy  iterations  env)   job-id: pb- = part-based collision
(defvar *ovn-queue*
  (list (list :hatori
              (list "pb-l2s-50x60" "kxrl2s-50x60/alt-bp1" 2000 *ovn-l2s-env*)
              (list "pb-l2s-50x80" "kxrl2s-50x80/alt-bp1" 2000 *ovn-l2s-env*)
              (list "pb-l4d" "kxrl4d/omni-bp1" 1500 *ovn-omni-env*)
              (list "pb-l2s-40x50" "kxrl2s-40x50/alt-bp1" 2000 *ovn-l2s-env*)
              (list :terrain "kxrl2s-50x60") (list :terrain "kxrl2s-40x50"))
        (list :ina24
              (list "pb-l2s" "kxrl2s/alt-bp1" 2000 *ovn-l2s-env*)
              (list "pb-l2s-70x100" "kxrl2s-70x100/alt-bp1" 2000 *ovn-l2s-env*)
              (list "pb-l2s-60x80" "kxrl2s-60x80/alt-bp1" 2000 *ovn-l2s-env*)
              (list "pb-a6g-leg" "kxra6g-leg/leg-v1" 1500
                    (list (cons "KXR_NJMAX" "3000") (cons "KXR_FEET_GAP_W" "0") (cons "KXR_STRIDE_W" "2.0") (cons "KXR_STRIDE_MAX" "0.03") (cons "KXR_PROGRESS_W" "1.0")))
              (list :terrain "kxrl2s") (list :terrain "kxrl2s-60x80"))
        (list :spark1
              (list "pb-l6" "kxrl6/omni-bp1" 1500 *ovn-omni-env*)
              (list "pb-l2s-40x80" "kxrl2s-40x80/alt-bp1" 2000 *ovn-l2s-env*))
        (list :spark2
              (list :finetune "l2g-col1" "pb-l2g" 1500)
              (list "pb-l4t" "kxrl4t/omni-bp1" 1500 (append (list (cons "KXR_OMNI_STD" "0.08") (cons "KXR_PROGRESS_W" "1.0")) *ovn-omni-env*)))))

(defun ovn-log (fmt &rest args)
  (let ((s (apply #'format nil fmt args)))
    (format t ";; ovn ~A ~A~%" (car (kxr-rl-sh "date +%H:%M")) s)
    (kxr-rl-sh (format nil "echo \"$(date '+%m-%d %H:%M') ~A\" >> ~A/docs/kxr_collision/data/overnight.log" s *kxr-train-kxreus-dir*))))

(defun ovn-done-p (host)
  "その host のリンクごとの当たり判定の仕事が全部終わったか"
  (case host
    (:hatori (and (kxr-rl-ssh host "grep -q PREDONE kxr_wireless_sim/alt/pre_eval.log 2>/dev/null && echo y")
                  (null (kxr-rl-ssh host "pgrep -f 'chain_ab.sh|chain_pre.sh' >/dev/null && echo busy"))))
    (:ina24 (null (kxr-rl-ssh host "pgrep -f 'chain_ab.sh|ts_sweep.sh' >/dev/null && echo busy")))
    (:spark1 (kxr-rl-ssh host "grep -q SWEEPDONE kxr_alt_sim/alt/kxrl2s-70x100_tsAB.log 2>/dev/null && echo y"))
    (:spark2 (and (kxr-rl-ssh host "grep -q SWEEPDONE kxr_alt_sim/alt/kxrl2s-40x80_tsAB.log 2>/dev/null && echo y")
                  (probe-file (format nil "~A/rl/l2g-col1" *kxr-train-kxreus-dir*))
                  (kxr-rl-sh "ls ~/kxreus/rl/l2g-col1/*_selfcol.json 2>/dev/null")))))

(defun ovn-wait-free (host)
  (while (kxr-rl-gpu-busy host 0) (unix:sleep 120)))

(defun ovn-terrain (host robot)
  "部品ごとの当たり判定で A+B の地形学習 3000 回（ts_sweep.sh, TAG=pbAB）"
  (let* ((base (if (member host '(:spark1 :spark2)) "kxr_alt_sim" "kxr_wireless_sim"))
         (home (if (member host '(:spark1 :spark2)) "/home/mi" "/home/inaba"))
         (lr (format nil "~A/~A/walking-kxr-rl/logs/rsl_rl/~A_rough/m2rough2-src" home base robot)))
    (ovn-wait-free host)
    (ovn-log "~A terrain pbAB ~A start" host robot)
    (kxr-rl-ssh host (format nil "cd ~A && TAG=pbAB HIST=6 CH=1 ~~/bin/gpu-ledger run --by u2004-claude --gpu 0 --note '~A part-based collision + A+B terrain, from rough-bp1 9997, +3000 it, ~~1.5 h' -- bash ts_sweep.sh ~A ~A ~A model_9997.pt 317 193 3000 3000 > alt/~A_pbAB.out 2>&1"
                             base robot robot base lr robot))
    (ovn-log "~A terrain pbAB ~A done" host robot)))

(defun ovn-host (host)
  (ovn-log "~A waiting for the link-collision jobs to finish" host)
  (until (ovn-done-p host) (unix:sleep 180))
  (ovn-log "~A start" host)
  (dolist (j (cdr (assoc host *ovn-queue*)))
    (cond
     ((eq (car j) :terrain) (ovn-terrain host (cadr j)))
     (t
      (let (id)
        (ovn-wait-free host)
        (if (eq (car j) :finetune)
            (progn (setq id (caddr j))
                   (kxr-rl-prepare "kxrl2g" :host host :generate nil)
                   (kxr-rl-finetune (cadr j) id :iterations (cadddr j) :host host :note "part-based collision, continue"))
          (progn (setq id (car j))
                 (kxr-rl-finetune-archived (cadr j) id :host host :iterations (caddr j) :env (cadddr j)
                                           :note (format nil "part-based collision hulls (eus2mujoco.l), from ~A" (cadr j)))))
        (ovn-log "~A ~A started" host id)
        (unix:sleep 120)
        (kxr-rl-wait id :interval 180)
        (unix:sleep 30)
        (kxr-rl-eval id :selfcol t)
        (ovn-log "~A ~A evaluated" host id)))))
  (ovn-log "~A all done" host))
