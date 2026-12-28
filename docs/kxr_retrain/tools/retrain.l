;;; docs/kxr_retrain/tools/retrain.l : EusLisp の body から作った部品ごとの凸包のモデルで、全 12 機種の
;;;   平地の全方向歩行と地形の歩行をやり直す（2026-12-28）
;;;   irteusgl kxr-rl.l docs/kxr_retrain/tools/retrain.l '(ovn-push-all)'      13 モデルを 4 台へ送る
;;;   irteusgl kxr-rl.l docs/kxr_retrain/tools/retrain.l '(ovn-host :hatori)'  ホストごとに 1 つずつ動かす
;;;   ジョブ名: bb- = body-based 平地、bbr- = その続きを地形 (rough) で、TAG=bbAB = kxrl2s の A+B 地形
(defvar *ovn-chain* (cons "KXR_SELFCOL_DEPTH" "0.001")) ;; 全部の部品の組で当たり判定、1 mm より深いめり込みだけが衝突 (robot_cfg.self_collision_plan)
(defvar *ovn-l2s-env* (list *ovn-chain* (cons "KXR_OMNI_RANGE" "0.3") (cons "KXR_FOOT_SITE" "centre") (cons "KXR_FEET_GAP_W" "0")
                            (cons "KXR_STRIDE_W" "2.0") (cons "KXR_STRIDE_SIGMA" "0.03") (cons "KXR_NJMAX" "3000")))
;; hatori (RTX 4080 16 GB) は全部の部品の組の当たり判定だと 4096 環境が載らない (21:30 に確かめた): 2048 環境にする
(nconc (assoc :hatori *kxr-rl-hosts*) (list :max-envs 2048))
(defvar *ovn-omni-env* (list *ovn-chain* (cons "KXR_OMNI_RANGE" "0.3") (cons "KXR_NJMAX" "3000")))
;; (job-id  archived-policy  iterations  env)   job-id: bb- = body-based part hulls
(defvar *ovn-queue*
  (list (list :hatori
              (list "bb-l2s-50x60" "kxrl2s-50x60/alt-bp1" 2000 *ovn-l2s-env*)
              (list "bb-l2s-50x80" "kxrl2s-50x80/alt-bp1" 2000 *ovn-l2s-env*)
              (list "bb-l4d" "kxrl4d/omni-bp1" 1500 *ovn-omni-env*)
              (list "bb-l2s-40x50" "kxrl2s-40x50/alt-bp1" 2000 *ovn-l2s-env*)
              (list :terrain "kxrl2s-50x60") (list :terrain "kxrl2s-40x50")
              (list :rough "bb-l4d" "bbr-l4d" 1500))
        (list :ina24
              (list "bb-l2s" "kxrl2s/alt-bp1" 2000 *ovn-l2s-env*)
              (list "bb-l2s-70x100" "kxrl2s-70x100/alt-bp1" 2000 *ovn-l2s-env*)
              (list "bb-l2s-60x80" "kxrl2s-60x80/alt-bp1" 2000 *ovn-l2s-env*)
              (list "bb-a6g-leg" "kxra6g-leg/leg-v1" 1500
                    (list *ovn-chain* (cons "KXR_NJMAX" "3000") (cons "KXR_FEET_GAP_W" "0") (cons "KXR_STRIDE_W" "2.0") (cons "KXR_STRIDE_MAX" "0.03") (cons "KXR_PROGRESS_W" "1.0")))
              (list :terrain "kxrl2s") (list :terrain "kxrl2s-60x80")
              (list :rough "bb-a6g-leg" "bbr-a6g-leg" 1500) (list :terrain "kxrl2s-50x80"))
        (list :spark1
              (list "bb-l6" "kxrl6/omni-bp1" 1500 *ovn-omni-env*)
              (list "bb-l2s-40x80" "kxrl2s-40x80/alt-bp1" 2000 *ovn-l2s-env*)
              (list :rough "bb-l6" "bbr-l6" 1500) (list :terrain "kxrl2s-70x100"))
        (list :spark2
              (list "bb-l2g" "kxrl2g/omni-bp1" 1500 *ovn-omni-env*)
              (list "bb-l4t" "kxrl4t/omni-bp1" 1500 (append (list (cons "KXR_OMNI_STD" "0.08") (cons "KXR_PROGRESS_W" "1.0")) *ovn-omni-env*))
              (list :rough "bb-l2g" "bbr-l2g" 1500) (list :rough "bb-l4t" "bbr-l4t" 1500) (list :terrain "kxrl2s-40x80"))))

(defvar *ovn-models* '("kxrl4t" "kxrl4d" "kxrl6" "kxrl2g" "kxra6g-leg" "kxrl2s" "kxrl2s-60x80" "kxrl2s-70x100"
                       "kxrl2s-50x80" "kxrl2s-40x80" "kxrl2s-50x60" "kxrl2s-40x50"))
(defun ovn-log (fmt &rest args)
  "docs/kxr_retrain/data/retrain.log に「月-日 時:分:秒 host 内容」で書く（スライドの時間の図に使う）"
  (let ((s (apply #'format nil fmt args)))
    (format t ";; ovn ~A ~A~%" (car (kxr-rl-sh "date +%H:%M")) s)
    (kxr-rl-sh (format nil "echo \"$(date '+%m-%d %H:%M:%S') ~A\" >> ~A/docs/kxr_retrain/data/retrain.log" s *kxr-train-kxreus-dir*))))

(defun ovn-push-all ()
  "13 モデル (urdfs, mjcf) と robot_cfg.py を 4 台へ送る"
  (dolist (h '(:hatori :ina24 :spark1 :spark2))
    (kxr-rl-push-code h :files (list "kxr_rl/robot_cfg.py"))
    (dolist (m *ovn-models*) (kxr-rl-push m h))
    (ovn-log "~A models pushed (body-based part hulls)" h)))

(defun ovn-done-p (host)
  "その host のリンクごとの当たり判定の仕事が全部終わったか"
  (case host
    (:hatori (and (kxr-rl-ssh host "grep -q PREDONE alt/pre_eval.log 2>/dev/null && echo y")
                  (null (kxr-rl-ssh host "pgrep -f '[c]hain_ab.sh|[c]hain_pre.sh' >/dev/null && echo busy"))))
    (:ina24 (null (kxr-rl-ssh host "pgrep -f '[c]hain_ab.sh|[t]s_sweep.sh' >/dev/null && echo busy")))
    (:spark1 (kxr-rl-ssh host "grep -q SWEEPDONE alt/kxrl2s-70x100_tsAB.log 2>/dev/null && echo y"))
    (:spark2 (and (kxr-rl-ssh host "grep -q SWEEPDONE alt/kxrl2s-40x80_tsAB.log 2>/dev/null && echo y")
                  (probe-file (format nil "~A/rl/l2g-col1" *kxr-train-kxreus-dir*))
                  (kxr-rl-sh "ls ~/kxreus/rl/l2g-col1/*_selfcol.json 2>/dev/null")))))

(defun ovn-wait-free (host)
  (while (kxr-rl-gpu-busy host 0) (unix:sleep 120)))

(defun ovn-terrain (host robot)
  "body の部品ごとの凸包で A+B の地形学習 3000 回（ts_sweep.sh, TAG=bbAB）。spark には gpu-ledger がない"
  (let* ((base (if (member host '(:spark1 :spark2)) "kxr_alt_sim" "kxr_wireless_sim"))
         (home (if (member host '(:spark1 :spark2)) "/home/mi" "/home/inaba"))
         (lr (format nil "~A/~A/walking-kxr-rl/logs/rsl_rl/~A_rough/m2rough2-src" home base robot)))
    (ovn-wait-free host)
    (ovn-log "~A terrain-AB ~A started" host robot)
    (kxr-rl-ssh host (format nil "~AKXR_SELFCOL_DEPTH=0.001 TAG=bbAB HIST=6 CH=1 ~A bash ts_sweep.sh ~A ~A ~A model_9997.pt 317 193 3000 3000 > alt/~A_bbAB.out 2>&1"
                             (if (kxr-rl-hget host :max-envs) (format nil "NENV=~A " (kxr-rl-hget host :max-envs)) "")
                             (if (kxr-rl-hget host :ledger)
                                 (format nil "~~/bin/gpu-ledger run --by u2004-claude --gpu 0 --note '~A body-based part hulls + A+B terrain, from rough-bp1 9997, +3000 it, ~~1.5 h' --" robot) "")
                             robot base lr robot))
    (ovn-log "~A terrain-AB ~A evaluated" host robot)))

(defun ovn-host (host)
  (ovn-log "~A start" host)
  (dolist (j (cdr (assoc host *ovn-queue*)))
    (cond
     ((eq (car j) :terrain) (ovn-terrain host (cadr j)))
     ((eq (car j) :rough)   ;; 平地の bb- の続きから地形 (rough) で追加学習し、坂・階段で評価
      (let ((from (cadr j)) (id (caddr j)))
        (ovn-wait-free host)
        (kxr-rl-finetune from id :preset "rough" :iterations (cadddr j) :host host :env (list *ovn-chain*)
                         :note "body-based part hulls, terrain (rough) from the flat bb- job")
        (ovn-log "~A ~A started" host id)
        (unix:sleep 120)
        (kxr-rl-wait id :interval 180)
        (unix:sleep 30)
        (kxr-rl-eval id :selfcol t)
        (dolist (tr (list "slope_up" "stairs_up" "stairs_down" "rough")) (kxr-rl-eval id :terrain tr))
        (ovn-log "~A ~A evaluated" host id)))
     (t
      (let (id)
        (ovn-wait-free host)
        (setq id (car j))
        (kxr-rl-finetune-archived (cadr j) id :host host :iterations (caddr j) :env (cadddr j)
                                  :note (format nil "body-based part hulls (eus2mujoco :body), flat omni walk, from ~A" (cadr j)))
        (ovn-log "~A ~A started" host id)
        (unix:sleep 120)
        (kxr-rl-wait id :interval 180)
        (unix:sleep 30)
        (kxr-rl-eval id :selfcol t)
        (ovn-log "~A ~A evaluated" host id)))))
  (ovn-log "~A all done" host))
