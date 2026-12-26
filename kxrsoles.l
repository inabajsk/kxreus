;;;
;;;	2020.6.11 Ducted fan thruster
;;;
(require :kxranimate)
;;(require :read-stl)
(require :eus2wrl)
(provide :kxrsoles)

(defun kxr-sole-a nil (kxr-small-sole 16 27))
(defun kxr-sole-b nil (kxr-small-sole 20 30))
(defun kxr-sole-c nil (kxr-small-sole 20 40))

(defun save-sole (xw yw zw tx ty tz r &optional (heel (/ xw 2.0))
		     inside)
  (let ((obj (kxr-small-sole xw yw zw tx ty tz r heel inside))
	(*contact-threshold* 0.000001)
	(*coplanar-threshold* 0.000001)
	(*epsilon* 0.000001)
        )
    (objects (list obj))
    (eus2stl
     (format
      nil
      "sole-heel-~A-~A-~A-~A-~A-~A-~A-~A-~A.stl" (round xw) (round yw) (round zw)
      (round tx) (round ty) (round tz) (round r) (round heel)
      (if inside (round inside) 0))
     obj
     :scale 1.0)
    ))
(defun save-test nil
  (save-sole 54 32 4 1.5 1.5 1.8 8)
  )
(defun save-soles nil
  (save-sole 54 32 4.0 1.5 1.5 1.8 8)
  (save-sole 60 36 5.0 2.0 2.0 2.0 8)
  (save-sole 80 40 7.0 2.0 3.0 2.0 10)
  (save-sole 80 50 8.0 3.0 3.0 2.0 16)
  (save-sole 80 60 8.0 3.0 3.0 2.5 18)
  (save-sole 80 70 8.0 3.0 3.0 2.5 18)
  (save-sole 100 50 8.0 3.0 3.0 3.0 18)
  (save-sole 100 60 8.0 3.0 3.0 3.0 18)
  (save-sole 100 70 8.0 3.0 3.0 3.0 18)
  )

(defun save-10cm-soles-old nil
  (save-sole 100 60 8.0 3.0 3.0 3.0 18)
  (save-sole 100 70 8.0 3.0 3.0 3.0 18)
  )

(defun save-10cm-soles nil
  (save-sole 100 60 8.0 3.0 3.0 3.0 18)
  (save-sole 100 70 8.0 3.0 3.0 3.0 18)
  )

(defun save-quad-soles nil
  ;;(save-sole 50 40 6.0 2.5 2.5 3.0 7 20)
  ;;(save-sole 60 50 6.0 2.5 2.5 3.0 8 25 20)
  ;;(save-sole 60 50 6.0 2.5 2.5 3.0 8 25 -20)
  ;;
  (save-sole 60 50 6.0 2.5 2.5 3.0 8 25 23)
  (save-sole 60 50 6.0 2.5 2.5 3.0 8 25 -23)
  )

(defun kxr-small-sole
  (&optional (xw 54.0) (yw 32) (zw 4) (tx 1.5) (ty 1.5) (tz 1.5) (r 8)
	     (heel (/ xw 2)) inside)
  (let* ((bod (make-fillet-cube xw yw zw r :segments 7))
	 (cylb (make-cylinder 4 6))
	 (cub (make-fillet-cube (- xw (* tx 2)) (- yw (* ty 2)) zw r :segments 7))
	 (cyl0 (make-cylinder 3.9 1.7 :segments 21))
	 (cyl1 (make-cylinder 1.0 20))
	 (cyl2 (make-cylinder 1.7 2.0))
	 (cyl3 (make-cylinder 2.2 20))
	 (z1 (- (+ (/ zw 2.0) 1.0)))
	 (z2 (- (+ (/ zw 2.0) 1.0)))
	 (yoffset 0)
	 (*contact-threshold* 0.000001)
	 (*coplanar-threshold* 0.000001)
	 (*epsilon* 0.000001)
	 c)    
    ;;(send cylb :locate (float-vector 0 0 -7))
    ;;(setq bod (body- bod cylb))
    (send cub :locate (float-vector 0 0 tz))
    (setq bod (body- bod cub))
    (send bod :locate (float-vector (- heel (/ xw 2.0)) 0 0))
    (if
	inside
	(if (> inside 0)
	    (send bod :translate (float-vector
				  0
				  (- (/ yw 2.0) inside) 0))
	  (send bod :translate (float-vector
				0
				(- (+ (/ yw 2.0) inside)) 0)))
      (when
	  (> yw 40.0)
	(setq yoffset (/ (- yw 40) 2))
	(send bod :translate (float-vector 0 yoffset 0))))
    (send cyl0 :locate (float-vector 0 0 (- (+ (- (/ zw 2) tz) 1.0))) :world)
    (setq bod (body+ bod cyl0))
    ;; outer 2mm
    (send cyl1 :locate (float-vector 10.5 10.5 z1) :world)
    (setq bod (body- bod cyl1))
    (send cyl2 :locate (float-vector 10.5 10.5 z2) :world)
    (setq bod (body- bod cyl2))
    (send cyl1 :locate (float-vector 10.5 -10.5 z1) :world)
    (setq bod (body- bod cyl1))
    (send cyl2 :locate (float-vector 10.5 -10.5 z2) :world)
    (setq bod (body- bod cyl2))
    (send cyl1 :locate (float-vector -10.5 -10.5 z1) :world)
    (setq bod (body- bod cyl1))
    (send cyl2 :locate (float-vector -10.5 -10.5 z2) :world)
    (setq bod (body- bod cyl2))
    (send cyl1 :locate (float-vector -10.5 10.5 z1) :world)
    (setq bod (body- bod cyl1))
    (send cyl2 :locate (float-vector -10.5 10.5 z2) :world)
    (setq bod (body- bod cyl2))
    ;; inner 2mm
    (setq d (/ (* 6 (sqrt 2)) 2))
    (send cyl1 :locate (float-vector d d z1) :world)
    (setq bod (body- bod cyl1))
    (send cyl2 :locate (float-vector d d z2) :world)
    (setq bod (body- bod cyl2))
    (send cyl1 :locate (float-vector d (- d) z1) :world)
    (setq bod (body- bod cyl1))
    (send cyl2 :locate (float-vector d (- d) z2) :world)
    (setq bod (body- bod cyl2))
    (send cyl1 :locate (float-vector (- d) (- d) z1) :world)
    (setq bod (body- bod cyl1))
    (send cyl2 :locate (float-vector (- d) (- d) z2) :world)
    (setq bod (body- bod cyl2))
    (send cyl1 :locate (float-vector (- d) d z1) :world)
    (setq bod (body- bod cyl1))
    (send cyl2 :locate (float-vector (- d) d z2) :world)
    (setq bod (body- bod cyl2))
    ;; sensor-hole 
    (setq d 7)
    (send cyl3 :locate (float-vector d d z1) :world)
    (setq bod (body- bod cyl3))
    (send cyl3 :locate (float-vector d (- d) z1) :world)
    (setq bod (body- bod cyl3))
    (send cyl3 :locate (float-vector (- d) (- d) z1) :world)
    (setq bod (body- bod cyl3))
    (send cyl3 :locate (float-vector (- d) d z1) :world)
    (setq bod (body- bod cyl3))
    ;;
    bod)
  )
#|
	  (make-prism
	   (list
	    (float-vector -55 -47.5  0)
	    (float-vector -58 -44.5  0)
	    (float-vector -58  44.5  0)
	    (float-vector -55  47.5  0)
	    (float-vector -10  47.5  0)
	    (float-vector   0  37.5  0)
	    (float-vector   0 -37.5  0)
	    (float-vector -10 -47.5  0)
	    )
	   (float-vector 0 0 3)))
|#
(defun save-plates nil
  (let (obj)
    (setq obj (kxr-body-square-plate))
    (objects (list obj))
    (eus2stl (format nil "square-front-plate.stl") obj :scale 1.0)
    (setq obj (kxr-body-square-plate :back t))
    (objects (list obj))
    (eus2stl (format nil "square-back-plate.stl") obj :scale 1.0)
    (setq obj (kxr-body-square-plate :half t :case-hole t))
    (objects (list obj))
    (eus2stl (format nil "square-back-half-plate.stl") obj :scale 1.0)
    (setq obj (kxr-body-square-plate :half t))
    (objects (list obj))
    (eus2stl (format nil "square-half-plate.stl") obj :scale 1.0)
    ))

(defun save-big-plates (&optional (xspace 6))
  (let (obj)
    (setq obj (kxr-square-plate :xspace xspace))
    (objects (list obj))
    (eus2stl (format nil "square-front-xspace-~A-plate.stl" xspace) obj :scale 1.0)
    (setq obj (kxr-square-plate :back t :xspace xspace))
    (objects (list obj))
    (eus2stl (format nil "square-back-xspace-~A-plate.stl" xspace) obj :scale 1.0)
    ))

(defun save-lidar-plates (&optional (xspace 6))
  (let (obj)
    (setq obj (kxr-square-plate :xspace xspace :lidar t))
    (objects (list obj))
    (eus2stl (format nil "square-lidar-xspace-~A-plate.stl" xspace) obj :scale 1.0)
    ))

(defun kxr-body-square-plate (&key back half (case-hole back))
  (let* ((bod
	  (make-fillet-cube (if half 28 59.5) 95 3 3 :segments 8))
	 (cylcz (make-cylinder 16 10 :segments 40))
	 (cylc (make-cylinder 10 10 :segments 40))
	 (cyls (make-cylinder 0.8 10))
	 (cylh (make-cylinder 1.0 10))
	 (cylz (make-cylinder 2.0 10))
	 (c (make-cascoords :pos (float-vector (+ -33 -10.5)  0 3)))
	 holes
	 (*contact-threshold* 0.000001)
	 (*coplanar-threshold* 0.000001)
	 (*epsilon* 0.000001)
	 )
    (if half
	(send bod :locate (float-vector -10.5 0 1.5) :world)
      (send bod :locate (float-vector (- (/ (* 10.5 5) 2.0)) 0 1.5) :world))
    (when back
      (send cylcz :locate (float-vector 2 0 2))
      (setq bod (body- bod cylcz))
      (send cylc :locate (float-vector 2 0 -1))
      (setq bod (body- bod cylc)))
    ;;
    (cond
     (half
      (dolist (i (list 0 2))
	(dolist (y (list -10.5 -22.5 -43.5 10.5 22.5 43.5))
	  (push
	   (float-vector (+ 0 (* i -10.5))  y 3)
	   holes))))
     (t
      (dolist (i (list 0 2))
	(dolist (y (list -22.5 -43.5 22.5 43.5))
	  (push
	   (float-vector (+ 0 (* i -10.5))  y 3)
	   holes)))
      (dolist (i (list 3 5))
	(dolist (y (list -10.5 -22.5 -43.5 10.5 22.5 43.5))
	  (push
	   (float-vector (+ 0 (* i -10.5))  y 3)
	   holes)))))
    (dolist (h holes)
      (send cylh :locate h :world)
      (send cylh :translate (float-vector 0 0 -4) :world)
      (setq bod (body- bod cylh))
      (send cylz :locate h :world)
      (send cylz :translate (float-vector 0 0 -1) :world)
      (setq bod (body- bod cylz))
      )
    ;;
    (setq holes nil)
    (when case-hole
      (cond
       (half
	(dolist (x (list -10.5))
	  (dolist (y (list -22.5 22.5))
	    (push (float-vector x  y 3) holes)))
	(dolist (h holes)
	  (send cyls :locate h :world)
	  (send cyls :translate (float-vector 0 0 -4) :world)
	  (setq bod (body- bod cyls))
	  ))
       (t
	(dolist (x (list -9.0 -42.0))
	  (dolist (y (list -22.5 22.5))
	    (push (float-vector x  y 3) holes)))
	(dolist (h holes)
	  (send cyls :locate h :world)
	  (send cyls :translate (float-vector 0 0 -4) :world)
	  (setq bod (body- bod cyls))
	  ))))
    bod)
  )

(defun kxr-square-plate-old (&key back half (case-hole back) (xspace 0)
			      lidar)
  (let* ((bod
	  (make-fillet-cube (if half 28 (+ xspace 59.5)) 95 3 3 :segments 8))
	 (cylcz (make-cylinder 16 10 :segments 40))
	 (cylc (make-cylinder 10 10 :segments 40))
	 (cyls (make-cylinder 0.8 10))
	 (cylh (make-cylinder 1.0 10))
	 (cylz (make-cylinder 2.0 10))
	 (c (make-cascoords :pos (float-vector (+ -33 -10.5)  0 3)))
	 holes
	 (*contact-threshold* 0.000001)
	 (*coplanar-threshold* 0.000001)
	 (*epsilon* 0.000001)
	 )
    (if half
	(send bod :locate (float-vector -10.5 0 1.5) :world)
      (send bod :locate (float-vector (- (/ xspace -2) (/ (* 10.5 5) 2.0)) 0 1.5) :world))
    (when back
      (send cylcz :locate (float-vector (- 2 xspace) 0 2))
      (setq bod (body- bod cylcz))
      (send cylc :locate (float-vector (- 2 xspace) 0 -1))
      (setq bod (body- bod cylc)))
    ;;
    (cond
     (half
      (dolist (x (list 0 (* 2 -10.5)))
	(dolist (y (list -10.5 -22.5 -43.5 10.5 22.5 43.5))
	  (push (float-vector x  y 3) holes))))
     (t
      (dolist (i (list 0 2))
	(dolist (y (if lidar
		       (list -10.5 -22.5 -43.5 10.5 22.5 43.5)
		       (list -22.5 -43.5 22.5 43.5)))
	  (push
	   (float-vector (+ 0 (* i -10.5))  y 3)
	   holes)))
      (dolist (i (list 3 5))
	(dolist (y (list -10.5 -22.5 -43.5 10.5 22.5 43.5))
	  (push
	   (float-vector (+ (- xspace) (* i -10.5))  y 3)
	   holes)))))
    (dolist (h holes)
      (send cylh :locate h :world)
      (send cylh :translate (float-vector 0 0 -4) :world)
      (setq bod (body- bod cylh))
      (send cylz :locate h :world)
      (send cylz :translate (float-vector 0 0 -1) :world)
      (setq bod (body- bod cylz))
      )
    ;;
    (setq holes nil)
    (when case-hole
      (cond
       (half
	(dolist (x (list -10.5))
	  (dolist (y (list -22.5 22.5))
	    (push (float-vector x  y 3) holes)))
	(dolist (h holes)
	  (send cyls :locate h :world)
	  (send cyls :translate (float-vector 0 0 -4) :world)
	  (setq bod (body- bod cyls))
	  ))
       (t
	(dolist (x (list -9.0 -42.0))
	  (dolist (y (list -22.5 22.5))
	    (push (float-vector x  y 3) holes)))
	(dolist (h holes)
	  (send cyls :locate h :world)
	  (send cyls :translate (float-vector (- xspace) 0 -4) :world)
	  (setq bod (body- bod cyls))
	  ))))
    bod)
  )

;;
(defun kxr-square-plate (&key back half (case-hole back) (xspace 0)
			      longer lidar (yspace 21)
			      (thickness (if longer 4 3))
			      (r 3))
  (let* ((bod    ;; 59.5  ;; 95
	  (make-fillet-cube
	   (if longer
	       (+ 8 (* 21 longer))
	     (if half (+ 7 21) (+ 7 xspace 10.5 (* 2 21))))
	   (if longer (+ 8 21)
	     (+ 8 12 12 (* 3 21)))
	   thickness r :segments 8))
	 (cylcz (make-cylinder 16 10 :segments 40))
	 (cylc (make-cylinder 10 10 :segments 40))
	 (cyls (make-cylinder 0.8 10))
	 (cylh (make-cylinder 1.0 10))
	 (cylz (make-cylinder 2.0 10))
	 (c (make-cascoords :pos (float-vector (+ -33 -10.5)  0 3)))
	 (lidar+ (make-fillet-cube (+ 8 21) (+ 8 (* 2 21)) thickness 3 :segments 8))
	 ;;(lidar- (make-fillet-cube 100 100 10 3 :segments 8))
	 holes
	 (*contact-threshold* 0.000001)
	 (*coplanar-threshold* 0.000001)
	 (*epsilon* 0.000001)
	 )
    (if longer
	(if lidar
	    (progn
	      #|
	      (send lidar- :locate
	      (float-vector (- (+ 10.5 4 50))
	      (+ 6 50)
	      0) :world)
	      (setq bod (body- bod lidar-))
	      (send lidar- :locate
	      (float-vector (+ 10.5 4 50)
	      (+ 6 50)
	      0) :world)
	      (setq bod (body- bod lidar-))
	      |#
	      (send lidar+ :locate (float-vector 0 (+ 10.5 yspace) 0) :world)
	      (setq bod (body+ bod lidar+))
	      (send bod :locate (float-vector (/ (+ 8 (* 21 longer)) 2.0)
					      (+ (/ yspace -2.0) -10.5)
					      (/ thickness 2.0)) :world)
	      )
	  (send bod :locate (float-vector (/ (+ 8 (* 21 longer)) 2.0) 0
					  (/ thickness 2.0)) :world))
      (if half
	  (send bod :locate (float-vector -10.5 0 1.5) :world)
	(send bod :locate (float-vector (- (/ xspace -2) (/ (* 10.5 5) 2.0)) 0 1.5) :world)))
    (when back
      (send cylcz :locate (float-vector (- 2 xspace) 0 2))
      (setq bod (body- bod cylcz))
      (send cylc :locate (float-vector (- 2 xspace) 0 -1))
      (setq bod (body- bod cylc)))
    ;;
    (cond
	(half
	 (dolist (x (list 0 (* 2 -10.5)))
	   (dolist (y (list -10.5 -22.5 -43.5 10.5 22.5 43.5))
	     (push (float-vector x  y 3) holes))))
      (longer
       (cond
	   (lidar
	    (dolist (y (list (- (/ yspace 2.0)) (+ (- (/ yspace 2.0)) -21)))
	      (dotimes (i (1+ longer))
		(push
		 (float-vector (+ 4 (* i 21)) y thickness)
		 holes)))
	    (dolist (y (list (/ yspace 2.0) (+ (/ yspace 2.0) 21)))
	      (dotimes (i 2)
		(push
		 (float-vector (+ 4 (* 21 (/ longer 2)) (* i 21)) y thickness)
		 holes))))
	 (t
	  (dolist (y (list -10.5 10.5))
	    (dotimes (i (1+ longer))
	      (push
	       (float-vector (+ 4 (* i 21)) y thickness)
	       holes))))))
      (t
       (dolist (i (list 0 2))
	 (dolist (y (if lidar
			(list -10.5 -22.5 -43.5 10.5 22.5 43.5)
		      (list -22.5 -43.5 22.5 43.5)))
	   (push
	    (float-vector (+ 0 (* i -10.5))  y thickness)
	    holes)))
       (dolist (i (list 3 5))
	 (dolist (y (list -10.5 -22.5 -43.5 10.5 22.5 43.5))
	   (push
	    (float-vector (+ (- xspace) (* i -10.5))  y thickness)
	    holes)))))
    ;;
    (dolist (h holes)
      (send cylh :locate h :world)
      (send cylh :translate (float-vector 0 0 (- (1+ thickness))) :world)
      (setq bod (body- bod cylh))
      (send cylz :locate h :world)
      (send cylz :translate (float-vector 0 0 -1) :world)
      (setq bod (body- bod cylz))
      )
    ;;
    (setq holes nil)
    (when case-hole
      (cond
	  (half
	   (dolist (x (list -10.5))
	     (dolist (y (list -22.5 22.5))
	       (push (float-vector x  y thickness) holes)))
	   (dolist (h holes)
	     (send cyls :locate h :world)
	     (send cyls :translate (float-vector 0 0 (- (1+ thickness))) :world)
	     (setq bod (body- bod cyls))
	     ))
	(t
	 (dolist (x (list -9.0 -42.0))
	   (dolist (y (list -22.5 22.5))
	     (push (float-vector x  y thickness) holes)))
	 (dolist (h holes)
	   (send cyls :locate h :world)
	   (send cyls :translate (float-vector (- xspace) 0 (- (1+ thickness)))
		 :world)
		 (setq bod (body- bod cyls))
	   ))))
    bod)
  )

(defun save-longer-plates (&optional (longer 5) (thickness 4))
  (let (obj)
    (setq obj (kxr-square-plate :longer longer :thickness thickness))
    (objects (list obj))
    (eus2stl (format nil "square-longer-~A-~A-plate.stl" longer thickness)
	     obj :scale 1.0)
    ))
(defun save-longer-lider-plates (&optional (longer 5) (thickness 4))
  (let ((obj (kxr-square-plate :longer longer :lidar t :thickness thickness)))
    (objects (list obj))
    (eus2stl (format nil "square-longer-~A-~A-lidar-plate.stl" longer thickness)
	     obj :scale 1.0))
  )
(defun save-longers nil
  (save-longer-plates 5 4)
  (save-longer-lider-plates 5 4)
  (save-longer-plates 7 4)
  (save-longer-lider-plates 7 4)
  (save-longer-plates 5 3)
  (save-longer-plates 7 3)
  )
(defun save-longers2 nil
  ;;(save-longer-plates 7 5)
  (save-longer-plates 7 6)
  )
;;

(defun side-bar (&key (len 45) (center-hole t))
  (let* (
	 (bod (make-fillet-cube (+ 7 21) 7 len 1.5))
	 (cylh (make-cylinder 0.75 10))
	 (*contact-threshold* 0.000001)
	 (*coplanar-threshold* 0.000001)
	 (*epsilon* 0.000001)
	 )
    (send bod :rotate pi/2 :y)
    (send cylh :rotate pi/2 :y :world)
    (send cylh :locate (float-vector (- (/ len 2) 8) 0 10.5) :world)
    (setq bod (body- bod cylh))
    (send cylh :locate (float-vector (- (/ len 2) 8) 0 -10.5) :world)
    (setq bod (body- bod cylh))
    (send cylh :locate (float-vector (- (/ len -2.0) 2) 0 10.5) :world)
    (setq bod (body- bod cylh)) 
    (send cylh :locate (float-vector (- (/ len -2.0) 2) 0 -10.5) :world)
    (setq bod (body- bod cylh))
    (when center-hole
      (setq cylh (make-cylinder 0.75 10))
      (send cylh :rotate -pi/2 :x :world)
      (dotimes (x 2)
	(dotimes (z 2)
	  (send cylh :locate (float-vector (+ -10.5 (* x 21))
					   2.5
					   (+ -10.5 (* z 21)))
		:world)
	  (setq bod (body- bod cylh))
	  (send cylh :locate (float-vector (+ -10.5 (* x 21))
					   -12.5
					   (+ -10.5 (* z 21)))
		:world)
	  (setq bod (body- bod cylh))
	  )))
    bod))

(defun save-side-bars nil
  (let (obj)
    (setq obj (side-bar))
    (objects (list obj))
    (eus2stl (format nil "body-side-bar.stl") obj :scale 1.0)
    (setq obj (side-bar :len 26))
    (objects (list obj))
    (eus2stl (format nil "spacer-bar.stl") obj :scale 1.0)
    )
  )
;;
(defun stop-bar (&key (xw 31.6) (yw 110.0) (zw 12.6) (r 4))
  (setq obj (make-fillet-cube xw yw (+ 2 zw) r :segments 10))
  (setq obj- (make-cube (+ 5 xw) yw (+ 2 zw)))
  (send obj- :locate (float-vector 0 -9 zw))
  (setq obj (body- obj obj-))
  (objects (list obj))
  (eus2stl (format nil "stop-bar2-~A-~A-~A-~A.stl" xw yw zw r) obj :scale 1.0)
  ;;(setq obj2- (make-fillet-cube (/ xw 2) (/ yw 2) (+ 5 zw) r :segments 10))
  ;;(setq obj (body- obj obj2-))
  (objects (list obj))
  (eus2stl (format nil "stop-bar3-~A-~A-~A-~A.stl" xw yw zw r) obj :scale 1.0)
  )

(defun stop-double-bar (&key (xw 67) (yw+ 12.6)
			     half
			     (yw- 69)
			     (yw (+ yw+ yw+ yw-))
			     (zw 31.6)
			     (dx 10.0)
			     (r 4))
  (let ((obj (make-fillet-cube xw yw zw r :segments 10))
	(obj- (make-fillet-cube xw yw- (+ 10 zw) r :segments 10))
	(obj-- (make-cube 100 30 100)))
    (send obj- :locate (float-vector -12 0 0))
    (setq obj (body- obj obj-))
    (when
	half
      (send obj-- :locate (float-vector -50 (/ yw -2.0) 0) :world)
      (setq obj (body- obj obj--)))
    (eus2stl (format nil "stop-double-~A-bar-~A-~A-~A-~A.stl"
		     (if half "half" "") xw yw zw r) obj :scale 1.0)
    (objects (list obj))
    ))
(defun save-stop-double-bars nil
  (stop-double-bar :xw 67)
  (stop-double-bar :xw 134)
  (stop-double-bar :xw 134 :half t)
  (stop-double-bar :xw 67 :yw- 133)
  (stop-double-bar :xw 134 :yw- 133)
  (stop-double-bar :xw 134 :yw- 133 :half t)
  )

(defun sit-bar0 (&key (xw 6) (xl+ 31) (xl- 29) (yw 25.6)
		     (zd 4.3) (zw (+ zd zd 2.8))
		     (zh 2.5))
  (let* (obj obj- obj--
	     (cyl1 (make-cylinder 1.0 100))
	     (cyl2 (make-cylinder 1.7 10.0))
	     (*contact-threshold* 0.000001)
	     (*coplanar-threshold* 0.000001)
	     (*epsilon* 0.000001))
    (setq obj (make-cube xw yw zw))
    (eus2stl (format nil "sit0-bar-~A-~A-~A.stl" xw yw zw) obj :scale 1.0)
    ;;
    (setq obj (make-cube (+ xw xl+) yw zw))
    (setq obj- (make-cube xl- (+ 10 yw) zw))
    (send obj- :locate (float-vector
			(- (- xw (- (/ (+ xw xl+) 2.0) (/ xl- 2.0))))
			0 (- (- zw zd)))
	  :world)
    (setq obj (body- obj obj-))
    ;;
    (setq obj-- (make-cube (+ xw xl+) (+ 10 yw) zw))
    (send obj-- :locate (float-vector (- xw) 0 (- zw zd)) :world)
    (setq obj (body- obj obj--))
    (objects (list obj))
    ;;
    (send cyl1 :rotate -pi/2 :y)
    (send cyl2 :rotate -pi/2 :y)
    (send cyl1 :locate (float-vector 0 10.5 (- (+ zh (- (/ zw 2.0) zd))))
	  :world)
    (send cyl2 :locate
	  (float-vector (- (- (/ (+ xw xl+) 2.0) 1.2))
			10.5
			(- (+ zh (- (/ zw 2.0) zd))))
	  :world)
    (setq obj (body- obj cyl1))
    (setq obj (body- obj cyl2))
    (send cyl1 :locate (float-vector 0 -10.5 (- (+ zh (- (/ zw 2.0) zd))))
	  :world)
    (send cyl2 :locate
	  (float-vector (- (- (/ (+ xw xl+) 2.0) 1.2))
			-10.5
			(- (+ zh (- (/ zw 2.0) zd))))
	  :world)
    (setq obj (body- obj cyl1))
    (setq obj (body- obj cyl2))
    (objects (list obj))
    (eus2stl (format nil "sit-bar-~A-~A-~A.stl" xw yw zw) obj :scale 1.0)  
    )
  )
  
(defun sit-bar (&key (xw 6) (xl+ 31) (xl- 29) (yw 25.6)
		     (zd 4.3) (zm 3.2)
		     (zw (+ zd zd zm))
		     (zh 2.5)
		     (bx 26)
		     )
  (let* (obj obj- obj--
	     hole box
	     (cyl1 (make-cylinder 1.0 100))
	     (cyl2 (make-cylinder 1.7 10.0))
	     (*contact-threshold* 0.000001)
	     (*coplanar-threshold* 0.000001)
	     (*epsilon* 0.000001))
    (setq obj (make-cube xw yw zw))
    (eus2stl (format nil "sit0-bar-~A-~A-~A.stl" xw yw zw) obj :scale 1.0)
    ;;
    (setq obj (make-cube (+ xw xl+) yw zw))
    (setq hole (make-cube 100 (- yw 10.0) 100))
    ;;(send hole :locate (float-vector (- (/ (+ xw xl+) -2.0) 50) 0 0))
    (send hole :locate (float-vector (- 60) 0 0))
    (setq obj (body- obj hole))
    ;;
    (setq box (make-cube bx (- yw 12) zm))
    (send box :locate (float-vector (+ bx (/ xw 2.0)) 0 0))
    (setq obj (body+ obj box))
    ;;
    (setq obj- (make-cube xl- (+ 10 yw) zw))
    (send obj- :locate (float-vector
			(- (- xw (- (/ (+ xw xl+) 2.0) (/ xl- 2.0))))
			0 (- (- zw zd)))
	  :world)
    (setq obj (body- obj obj-))
    ;;
    (setq obj-- (make-cube (+ xw xl+) (+ 10 yw) zw))
    (send obj-- :locate (float-vector (- xw) 0 (- zw zd)) :world)
    (setq obj (body- obj obj--))
    (objects (list obj))
    ;;
    (send cyl1 :rotate -pi/2 :y)
    (send cyl2 :rotate -pi/2 :y)
    (send cyl1 :locate (float-vector 0 10.5 (- (+ zh (- (/ zw 2.0) zd))))
	  :world)
    (send cyl2 :locate
	  (float-vector (- (- (/ (+ xw xl+) 2.0) 1.2))
			10.5
			(- (+ zh (- (/ zw 2.0) zd))))
	  :world)
    (setq obj (body- obj cyl1))
    (setq obj (body- obj cyl2))
    (send cyl1 :locate (float-vector 0 -10.5 (- (+ zh (- (/ zw 2.0) zd))))
	  :world)
    (send cyl2 :locate
	  (float-vector (- (- (/ (+ xw xl+) 2.0) 1.2))
			-10.5
			(- (+ zh (- (/ zw 2.0) zd))))
	  :world)
    (setq obj (body- obj cyl1))
    (setq obj (body- obj cyl2))
    (objects (list obj))
    (eus2stl (format nil "sit-bar-~A-~A-~A.stl" xw yw zw) obj :scale 1.0)  
    )
  )
  
;;
(defun side-frame ()
  (let*
      (
       ;;(bod (make-fillet-cube 5 (+ 7 10.5) (+ 5 21) 1.5 :segments 8))
       (bod (make-fillet-cube (+ 5 21) (+ 7 10.5) 5 1.5 :segments 8))
       (bod- (make-cube 10 10 30))
       (*contact-threshold* 0.000001)
       (*coplanar-threshold* 0.000001)
       (*epsilon* 0.000001)
       )
    (send bod :rotate pi/2 :y)
    (send bod- :locate (float-vector -5 (+ -1.75 -5)  0) :world)
    (setq bod (body- bod bod-))
    (send bod- :locate (float-vector -5 (+ 1.75 5) 0) :world)
    (setq bod (body- bod bod-))
    bod)
  )
(defun side-frames nil
  (setq obj (side-frame))
  (objects (list obj))
  )
;;
(defun angle-frame (&key (len 26) (thickness 2) double)
  (let* (
	 (bod (make-fillet-cube (+ 5 21) (+ 7 10.5)
				(if double (+ len (* 2 thickness))
				  (+ len thickness))
				1.5))
	 (bod- (make-cube (+ 10 21) (+ 7 10.5)
			  (if double len (+ len thickness))))
	 (cylh (make-cylinder 0.75 10))
	 (cylc (make-cylinder 1.3 10))
	 (cylz (make-cylinder 1.8 10))
	 (*contact-threshold* 0.000001)
	 (*coplanar-threshold* 0.000001)
	 (*epsilon* 0.000001)
	 )
    (if double
	(send bod- :locate (float-vector 0 7 0) :world)
      (send bod- :locate (float-vector 0 7 (- thickness)) :world))
    (setq bod (body- bod bod-))
    (send bod :rotate pi/2 :y)
    (send bod :locate (float-vector 
		       (if double
			   0
			 (- (/ (+ thickness len) 2.0)
			    (/ len 2.0)))
		       (/ 10.5 2.0) 0) :world)
    ;;
    (send cylh :rotate pi/2 :y :world)
    (send cylz :rotate pi/2 :y :world)
    (send cylh :locate (float-vector (- (/ len 2) 5) 10.5 10.5) :world)
    (setq bod (body- bod cylh))
    (send cylz :locate (float-vector (+ thickness (/ len 2.0) -0.5) 10.5 10.5) :world)
    (setq bod (body- bod cylz))
    (send cylh :locate (float-vector (- (/ len 2) 5) 10.5 -10.5) :world)
    (setq bod (body- bod cylh))
    (send cylz :locate (float-vector (+ thickness (/ len 2.0) -0.5) 10.5 -10.5)
	  :world)
    (setq bod (body- bod cylz))
    (send cylc :rotate -pi/2 :x :world)
    (send cylc :locate (float-vector 0 -5 0) :world)
    (setq bod (body- bod cylc))
    (cond
	(double
	 (send cylh :rotate pi :y :world)
	 (send cylz :rotate pi :y :world)
	 (send cylh :locate (float-vector (+ (/ len -2.0) 8) 10.5 10.5) :world)
	 (setq bod (body- bod cylh))
	 (send cylz :locate (float-vector (- (/ len -2.0) -0.5 thickness)
					  10.5 10.5) :world)
	 (setq bod (body- bod cylz))
	 (send cylh :locate (float-vector (+ (/ len -2.0) 8) 10.5 -10.5) :world)
	 (setq bod (body- bod cylh))
	 (send cylz :locate (float-vector (- (/ len -2.0) -0.5 thickness)
					  10.5 -10.5)
	       :world)
	 (setq bod (body- bod cylz))
	 )
      (t
       (send cylh :locate (float-vector (- (/ len -2.0) 2) 0 10.5) :world)
       (setq bod (body- bod cylh)) 
       (send cylh :locate (float-vector (- (/ len -2.0) 2) 0 -10.5) :world)
       (setq bod (body- bod cylh))
       ;;
       (setq cylh (make-cylinder 0.75 10))
       (send cylh :rotate -pi/2 :x :world)))
    ;;
    (setq cylh (make-cylinder 0.8 10))
    (send cylh :rotate pi/2 :x :world)
    (dotimes (z 2)
      (send cylh :locate (float-vector (+ -10.5 (* 1 21))
				       5
				       (+ -10.5 (* z 21)))
	    :world)
      (setq bod (body- bod cylh))
      )
    (when double
      (dotimes (z 2)
	(send cylh :locate (float-vector (+ -10.5 (* 0 21))
					 5
					 (+ -10.5 (* z 21)))
	      :world)
	(setq bod (body- bod cylh))
	))
    (dotimes (i 4)
      (send cylh :locate (float-vector (* 6 (sin (+ (* 0.5 pi/2)
						    (* pi/2 i))))
				       5
				       (* 6 (cos (+ (* 0.5 pi/2)
						    (* pi/2 i)))))					
	    :world)
      (setq bod (body- bod cylh))
      )
    bod))

(defun angle-frames nil
;;  (setq obj (angle-frame))
;;  (objects (list obj))
;;  (eus2stl (format nil "angle-frame.stl") obj :scale 1.0)
  ;;
  (setq obj (angle-frame :double t))
  (objects (list obj))
  (eus2stl (format nil "angle-double-frame.stl") obj :scale 1.0)
  )

(defun knee-frames nil
  (setq obj (knee-frame))
  (objects (list obj))
  (eus2stl (format nil "knee-frame.stl") obj :scale 1.0)
  )

(defun knee-frame (&key (len 26) (thickness 2))
  (let* (
	 (bod (make-fillet-cube (+ 5 21) (+ 7 21 10.5)
				(+ len (* 2 thickness))
				1.5))
	 (bod- (make-cube (+ 10 21) (+ 7 21 10.5) len))
	 (cylh (make-cylinder 0.75 10))
	 (cylc (make-cylinder 1.3 10))
	 (cylz (make-cylinder 1.8 10))
	 (*contact-threshold* 0.000001)
	 (*coplanar-threshold* 0.000001)
	 (*epsilon* 0.000001)
	 )
    (send bod- :locate (float-vector 0 (+ 7 21) 0) :world)
    (setq bod (body- bod bod-))
    
    (send bod :rotate pi/2 :y)
    (send bod :locate (float-vector 0 (/ 10.5 2.0) 0) :world)
    ;;
    (send cylh :rotate pi/2 :y :world)
    (send cylz :rotate pi/2 :y :world)
    (send cylh :locate (float-vector (- (/ len 2) 5) 21 10.5) :world)
    (setq bod (body- bod cylh))
    (send cylz :locate (float-vector (+ thickness (/ len 2.0) -0.5) 21.0 10.5) :world)
    (setq bod (body- bod cylz))
    (send cylh :locate (float-vector (- (/ len 2) 5) 21 -10.5) :world)
    (setq bod (body- bod cylh))
    (send cylz :locate (float-vector (+ thickness (/ len 2.0) -0.5) 21.0 -10.5)
	  :world)
    (setq bod (body- bod cylz))
    ;;
    (send cylh :rotate pi :y :world)
    (send cylz :rotate pi :y :world)
    (send cylh :locate (float-vector (+ (/ len -2.0) 8) 21.0 10.5) :world)
    (setq bod (body- bod cylh))
    (send cylz :locate (float-vector (- (/ len -2.0) -0.5 thickness)
				     21.0 10.5) :world)
    (setq bod (body- bod cylz))
    (send cylh :locate (float-vector (+ (/ len -2.0) 8) 21.0 -10.5) :world)
    (setq bod (body- bod cylh))
    (send cylz :locate (float-vector (- (/ len -2.0) -0.5 thickness)
				     21.0 -10.5) :world)
    (setq bod (body- bod cylz))
    ;;
    ;; -y plane
    (setq cylc (make-cylinder 1.3 10))
    (send cylc :rotate -pi/2 :x :world)
    (send cylc :locate (float-vector 0 -15 0) :world)
    (setq bod (body- bod cylc))
    (setq cylh (make-cylinder 0.8 10))
    (send cylh :rotate pi/2 :x :world)
    (dotimes (x 2)
      (dotimes (z 2)
	(send cylh :locate (float-vector (+ -10.5 (* x 21))
					 -12
					 (+ -10.5 (* z 21)))
	      :world)
	(setq bod (body- bod cylh))
	))
    (dotimes (i 4)
      (send cylh :locate (float-vector (* 6 (sin (+ (* 0.5 pi/2)
						    (* pi/2 i))))
				       -12
				       (* 6 (cos (+ (* 0.5 pi/2)
						    (* pi/2 i)))))					
	    :world)
      (setq bod (body- bod cylh))
      )
    ;; +x plane
    (setq cylh (make-cylinder 0.8 10))
    (setq cylc (make-cylinder 1.3 10))
    (send cylc :locate (float-vector 0 0 7) :world)
    (setq bod (body- bod cylc))
    (dotimes (x 2)
      (dotimes (y 2)
	(send cylh :locate (float-vector (+ -10.5 (* x 21))
					 (+ -10.5 (* y 21))
					 10)
	      :world)
	(setq bod (body- bod cylh))
	))
    (dotimes (i 4)
      (send cylh :locate (float-vector (* 6 (sin (+ (* 0.5 pi/2)
						    (* pi/2 i))))
				       (* 6 (cos (+ (* 0.5 pi/2)
						    (* pi/2 i))))
				       12)
	    :world)
      (setq bod (body- bod cylh))
      )
    bod))

(defun test-soles  nil
  (dolist (n (list "40x50" "50x60" "50x80" "40x80" "60x80" "70x100"))
    (load (format nil "models/kxrl2s-~A" n))
    (objects (list (apply (read-from-string (format nil "kxrl2s-~A" n)) nil)))
    (do-until-key
        (x::window-main-one)
      )
    )
  )

(defun gen-kxrl2s-robots  nil
  (dolist (n (list "40x50" "50x60" "50x80" "40x80" "60x80" "70x100"))
    (kxr-make-robot (format nil "kxrl2s-~A" n) :viewer nil)
    )
  )
