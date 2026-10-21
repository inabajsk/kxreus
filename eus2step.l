;;;
;;; eus2step.l : EusLisp robot-model (winged-edge body) -> STEP (ISO 10303-21, AP214) writer
;;;
;;;   2026.10.19
;;;
;;; EusLispのwinged-edge型body(face/hole/edge/vertex)で作られたロボットモデル
;;; (make-kxr-robot "name" :model nil や irteus/demo の sample-robot 等の
;;; robot-model / cascaded-link)を、三角メッシュにせずに、そのままの
;;; 多面体境界表現(ADVANCED_BREP: PLANE + LINE の B-rep)としてSTEPに書き出す。
;;;
;;;  - 各body       -> MANIFOLD_SOLID_BREP (CLOSED_SHELL / ADVANCED_FACE / EDGE_LOOP)
;;;                    eusのedgeは両側のfaceで共有されるので、STEPのEDGE_CURVEも1本を
;;;                    ORIENTED_EDGEの向き(.T./.F.)で2つのfaceから共有する
;;;                    faceの穴(hole)は FACE_BOUND (外周は FACE_OUTER_BOUND)
;;;  - 各body色     -> STYLED_ITEM + COLOUR_RGB (AP214の色、CADでそのまま表示される)
;;;  - 各link       -> PRODUCT (部品)。形状はlinkローカル座標系、関節角0の姿勢で
;;;                    ロボット(組立品)に配置(NEXT_ASSEMBLY_USAGE_OCCURRENCE)
;;;  - 関節/質量/limb等 -> PROPERTY_DEFINITION + DESCRIPTIVE_REPRESENTATION_ITEM
;;;                    (AP214のユーザ定義属性。CADでは属性として見え、step-model.lの
;;;                     load-step-robot がこれを読んでrobot-modelを復元する)
;;;
;;; 単位: mm, 角度は度(関節角などのメタデータ)。
;;;
;;; 使い方:
;;;   (load "eus2step.l")
;;;   (dump-robot-step robot "foo.stp")                  ;; 任意のrobot-model/cascaded-link
;;;   (kxr-robot-to-step "kxrl2l5a3h2")                  ;; -> stps/kxrl2l5a3h2.stp
;;;   (dump-bodies-step (list (make-cube 10 20 30)) "cube.stp") ;; bodyのリスト
;;;
;;; 読み込みは step-model.l の (load-step-robot "foo.stp")。
;;;


(defvar *step-stream* nil)
(defvar *step-id* 0)
(defvar *step-color-styles* nil)  ;; ("r g b" . psa-id)
(defvar *step-styled-items* nil)
(defvar *step-context* nil)       ;; GEOMETRIC_REPRESENTATION_CONTEXT id
(defvar *step-product-context* nil)
(defvar *step-pd-context* nil)
(defvar *eus2step-dir*
  (let ((d (car *loader-current-directory*)))
    (if (and d (> (length d) 0) (eq (elt d 0) #\/)) (string-right-trim "/" d) (unix:getwd))))

;;; ---- 低レベル出力 ----

;; EusLispのformatの~Fは幅指定がないと正しく動かないので幅つきで書いて空白を取る
(defun step-real (x)
  (let* ((s (string-trim " " (format nil "~20,8F" (float x))))
         (p (position #\. s)))
    (when p
      (setq s (string-right-trim "0" s))
      (if (= (length s) (1+ p)) (setq s (concatenate string s "0"))))
    (if (or (string= s "-0.0") (string= s "-0.")) "0." s)))

(defun step-vec (v)
  (format nil "(~A,~A,~A)" (step-real (elt v 0)) (step-real (elt v 1)) (step-real (elt v 2))))

(defun step-str (s)
  "STEPの文字列リテラル('は''にする)"
  (let ((str (if (stringp s) s (format nil "~A" s))) (out nil))
    (dotimes (i (length str))
      (let ((c (char str i)))
        (push c out)
        (if (eq c #\') (push c out))))
    (concatenate string "'" (coerce (nreverse out) string) "'")))

(defun step-refs (ids)
  ;; 面数の多いbody(STL由来のfaceset等)でO(n^2)にならないよう文字列ストリームで作る
  (let ((s (make-string-output-stream 1024)) (first t))
    (princ "(" s)
    (dolist (i ids)
      (unless first (princ "," s))
      (setq first nil)
      (princ "#" s) (princ i s))
    (princ ")" s)
    (get-output-stream-string s)))

(defun step-entity (fmt &rest args)
  "新しいentity #id=... を書き出してidを返す"
  (let ((id (incf *step-id*)))
    (format *step-stream* "#~A=" id)
    (apply #'format *step-stream* fmt args)
    (format *step-stream* ";~%")
    id))

(defun step-bool (b) (if b ".T." ".F."))

;;; ---- 幾何要素 ----

(defun step-point (v) (step-entity "CARTESIAN_POINT('',~A)" (step-vec v)))
(defun step-direction (v) (step-entity "DIRECTION('',~A)" (step-vec (normalize-vector v))))

(defun step-axis2 (pos z x)
  (let ((p (step-point pos)) (zd (step-direction z)) (xd (step-direction x)))
    (step-entity "AXIS2_PLACEMENT_3D('',#~A,#~A,#~A)" p zd xd)))

(defun step-axis2-coords (c)
  "coordinatesをAXIS2_PLACEMENT_3Dとして書く(z軸=rotの3列目, x軸=1列目)"
  (let ((r (send c :worldrot)))
    (step-axis2 (send c :worldpos) (matrix-column r 2) (matrix-column r 0))))

(defun step-perp-vector (z)
  (let ((x (if (< (abs (elt z 0)) 0.9) #f(1 0 0) #f(0 1 0))))
    (normalize-vector (v- x (scale (v. x z) z)))))

;;; ---- 色 ----

(defun step-body-color (b)
  "bodyの色(#f(r g b) か nil)"
  (let ((c (get b :face-color)))
    (when (and c (not (vectorp c))) (setq c (gl::find-color c)))
    (when (and (null c) (find-method b :glvertices) (send b :glvertices))
      ;; glverticesしか色を持っていない場合(urdf2eus等で作ったbody)
      (let* ((m (send (send b :glvertices) :get-meshinfo :material 0))
             (d (cadr (assoc :diffuse m))))
        (setq c d)))
    (and c (>= (length c) 3) c)))

(defun step-color-style (col)
  "色ごとにPRESENTATION_STYLE_ASSIGNMENTを1つ作って共有する"
  (let* ((key (format nil "~A ~A ~A" (step-real (elt col 0)) (step-real (elt col 1)) (step-real (elt col 2))))
         (a (assoc key *step-color-styles* :test #'string=)))
    (if a (cdr a)
      (let* ((rgb (step-entity "COLOUR_RGB('',~A,~A,~A)" (step-real (elt col 0)) (step-real (elt col 1)) (step-real (elt col 2))))
             (fac (step-entity "FILL_AREA_STYLE_COLOUR('',#~A)" rgb))
             (fas (step-entity "FILL_AREA_STYLE('',(#~A))" fac))
             (ssfa (step-entity "SURFACE_STYLE_FILL_AREA(#~A)" fas))
             (sss (step-entity "SURFACE_SIDE_STYLE('',(#~A))" ssfa))
             (ssu (step-entity "SURFACE_STYLE_USAGE(.BOTH.,#~A)" sss))
             (psa (step-entity "PRESENTATION_STYLE_ASSIGNMENT((#~A))" ssu)))
        (push (cons key psa) *step-color-styles*)
        psa))))

(defun step-style-item (item col)
  (when col
    (push (step-entity "STYLED_ITEM('color',(#~A),#~A)" (step-color-style col) item)
          *step-styled-items*)))

;;; ---- winged-edge body -> MANIFOLD_SOLID_BREP ----

(defun step-write-loop (verts edges vtab etab xform)
  "polygon(faceまたはhole)の1周をEDGE_LOOPとして書く。
   verts は (v0 v1 ... vn-1 v0)、edges[i] は verts[i]->verts[i+1] を結ぶwinged edge"
  (let (oes)
    (dotimes (i (length edges))
      (let* ((e (elt edges i)) (v (elt verts i))
             (ec (gethash e etab)))
        (unless ec
          ;; edgeは2つのfaceで共有されるので最初に出てきたときに1度だけ書く
          (let* ((p (gethash (e . pvert) vtab)) (n (gethash (e . nvert) vtab))
                 (pp (send xform :transform-vector (e . pvert)))
                 (np (send xform :transform-vector (e . nvert)))
                 (d (v- np pp)) (len (norm d))
                 (dir (step-direction (if (> len 1e-12) d #f(1 0 0))))
                 (vec (step-entity "VECTOR('',#~A,~A)" dir (step-real len)))
                 (ln (step-entity "LINE('',#~A,#~A)" (car p) vec)))
            (setq ec (step-entity "EDGE_CURVE('',#~A,#~A,#~A,.T.)" (cdr p) (cdr n) ln))
            (setf (gethash e etab) ec)))
        (push (step-entity "ORIENTED_EDGE('',*,*,#~A,~A)" ec (step-bool (eq (e . pvert) v))) oes)))
    (step-entity "EDGE_LOOP('',~A)" (step-refs (nreverse oes)))))

(defun step-write-body (b xform &key (name (send b :name)))
  "body bのMANIFOLD_SOLID_BREPを書いてidを返す。xformは頂点座標(world)を書き出し座標系に移す変換"
  (let ((vtab (make-hash-table :test #'eq :size (* 2 (max 10 (length (send b :vertices))))))
        (etab (make-hash-table :test #'eq :size (* 2 (max 10 (length (send b :edges))))))
        faces open)
    ;; 頂点: CARTESIAN_POINT と VERTEX_POINT
    (dolist (v (send b :vertices))
      (unless (gethash v vtab)
        (let ((p (step-point (send xform :transform-vector v))))
          (setf (gethash v vtab) (cons p (step-entity "VERTEX_POINT('',#~A)" p))))))
    (setq open (step-open-body-p b))
    (dolist (f (send b :faces))
      (let* ((lverts (mapcar #'(lambda (v) (send xform :transform-vector v)) (cdr (send f :vertices))))
             (nrm (let ((n (face-normal-vector lverts)))
                    (if (> (norm n) 0.5) n (send xform :rotate-vector (send f :normal)))))
             (x (step-perp-vector nrm))
             (outer (step-write-loop (send f :vertices) (send f :edges) vtab etab xform))
             (bounds (list (step-entity "FACE_OUTER_BOUND('',#~A,.T.)" outer))))
        ;; eusのholeはfaceの法線に対して逆回り(時計回り)で、STEPのFACE_BOUNDの規約と同じ
        (dolist (h (send f :holes))
          (push (step-entity "FACE_BOUND('',#~A,.T.)"
                             (step-write-loop (send h :vertices) (send h :edges) vtab etab xform))
                bounds))
        (let ((pl (step-entity "PLANE('',#~A)" (step-axis2 (car lverts) nrm x))))
          (push (step-entity "ADVANCED_FACE('',~A,#~A,.T.)" (step-refs (nreverse bounds)) pl) faces))))
    (if open
        ;; STL由来のfaceset等、閉じていない面の集合はOPEN_SHELLとして書く
        (step-entity "SHELL_BASED_SURFACE_MODEL(~A,(#~A))" (step-str (if name (format nil "~A" name) ""))
                     (step-entity "OPEN_SHELL('',~A)" (step-refs (nreverse faces))))
      (step-entity "MANIFOLD_SOLID_BREP(~A,#~A)" (step-str (if name (format nil "~A" name) ""))
                   (step-entity "CLOSED_SHELL('',~A)" (step-refs (nreverse faces)))))))

(defun step-open-body-p (b)
  (dolist (e (send b :edges) nil)
    (if (or (null (e . pface)) (null (e . nface))) (return t))))

;; 厚さ0のcube(sample-robotの(make-cube 25 25 0)など)はソリッドとして不正なのでSTEPには書かない
(defun step-degenerate-body-p (b)
  (when (and (derivedp b body) (< (abs (send b :volume)) 1e-6))
    (warning-message 3 ";; eus2step: skip degenerate (zero volume) body ~A ~A~%" (send b :name) (car (send b :csg)))
    t))

;;; ---- ヘッダ/コンテキスト ----

(defun step-2digits (n) (if (< n 10) (format nil "0~A" n) (format nil "~A" n)))

(defun step-write-header (fname &key (description "EusLisp robot model") (author ""))
  (format *step-stream* "ISO-10303-21;~%HEADER;~%")
  (format *step-stream* "FILE_DESCRIPTION((~A),'2;1');~%" (step-str description))
  (let* ((tm (unix:localtime))
         (sec (elt tm 0)) (min (elt tm 1)) (hour (elt tm 2))
         (day (elt tm 3)) (mon (elt tm 4)) (year (elt tm 5)))
    (format *step-stream* "FILE_NAME(~A,'~A-~A-~AT~A:~A:~A',(~A),(''),'eus2step.l (kxreus)','EusLisp','');~%"
            (step-str (format nil "~A.~A" (pathname-name fname) (pathname-type fname)))
            (+ 1900 year) (step-2digits (+ 1 mon)) (step-2digits day)
            (step-2digits hour) (step-2digits min) (step-2digits sec)
            (step-str author)))
  (format *step-stream* "FILE_SCHEMA(('AUTOMOTIVE_DESIGN { 1 0 10303 214 1 1 1 1 }'));~%ENDSEC;~%DATA;~%"))

(defun step-write-context ()
  (let* ((ac (step-entity "APPLICATION_CONTEXT('core data for automotive mechanical design processes')"))
         (lu (progn (step-entity "APPLICATION_PROTOCOL_DEFINITION('international standard','automotive_design',2000,#~A)" ac)
                    (step-entity "(LENGTH_UNIT()NAMED_UNIT(*)SI_UNIT(.MILLI.,.METRE.))")))
         (au (step-entity "(NAMED_UNIT(*)PLANE_ANGLE_UNIT()SI_UNIT($,.RADIAN.))"))
         (su (step-entity "(NAMED_UNIT(*)SI_UNIT($,.STERADIAN.)SOLID_ANGLE_UNIT())"))
         (um (step-entity "UNCERTAINTY_MEASURE_WITH_UNIT(LENGTH_MEASURE(1.E-04),#~A,'distance_accuracy_value','confusion accuracy')" lu)))
    (setq *step-product-context* (step-entity "PRODUCT_CONTEXT('',#~A,'mechanical')" ac))
    (setq *step-pd-context* (step-entity "PRODUCT_DEFINITION_CONTEXT('part definition',#~A,'design')" ac))
    (setq *step-context*
          (step-entity "(GEOMETRIC_REPRESENTATION_CONTEXT(3)GLOBAL_UNCERTAINTY_ASSIGNED_CONTEXT((#~A))GLOBAL_UNIT_ASSIGNED_CONTEXT((#~A,#~A,#~A))REPRESENTATION_CONTEXT('Context3D','3D Context with UNIT and UNCERTAINTY'))"
                       um lu au su))))

(defun step-write-product (name &optional (desc ""))
  "PRODUCT..PRODUCT_DEFINITION_SHAPEを書き (pd . pds) を返す"
  (let* ((p (step-entity "PRODUCT(~A,~A,~A,(#~A))" (step-str name) (step-str name) (step-str desc) *step-product-context*))
         (pdf (progn (step-entity "PRODUCT_RELATED_PRODUCT_CATEGORY('part',$,(#~A))" p)
                     (step-entity "PRODUCT_DEFINITION_FORMATION('','',#~A)" p)))
         (pd (step-entity "PRODUCT_DEFINITION('design','',#~A,#~A)" pdf *step-pd-context*))
         (pds (step-entity "PRODUCT_DEFINITION_SHAPE('','',#~A)" pd)))
    (cons pd pds)))

;; EusLispのprintは浮動小数を6桁でしか書かない(printer.cの"%1.6e")ので、メタデータは
;; 12桁で書く独自のprinterで文字列にする(end-coordsや質量特性を往復で劣化させないため)
(defun step-lisp-float (x)
  (let ((s (string-trim " " (format nil "~30,12F" (float x)))))
    (setq s (string-right-trim "0" s))
    (if (= (char s (1- (length s))) #\.) (setq s (concatenate string s "0")))
    s))

(defun step-lisp-string (x)
  (cond
   ((or (stringp x) (symbolp x) (integerp x)) (format nil "~S" x))
   ((floatp x) (step-lisp-float x))
   ((float-vector-p x)
    (let ((s (make-string-output-stream 64)))
      (princ "#f(" s)
      (dotimes (i (length x)) (if (> i 0) (princ " " s)) (princ (step-lisp-float (elt x i)) s))
      (princ ")" s)
      (get-output-stream-string s)))
   ((and (arrayp x) (not (vectorp x)) (= (array-rank x) 2) (floatp (aref x 0 0)))
    (let ((s (make-string-output-stream 64)))
      (princ "#2f(" s)
      (dotimes (i (array-dimension x 0))
        (princ "(" s)
        (dotimes (j (array-dimension x 1)) (if (> j 0) (princ " " s)) (princ (step-lisp-float (aref x i j)) s))
        (princ ")" s))
      (princ ")" s)
      (get-output-stream-string s)))
   ((consp x)
    (let ((s (make-string-output-stream 64)) (first t))
      (princ "(" s)
      (while (consp x)
        (unless first (princ " " s))
        (setq first nil)
        (princ (step-lisp-string (pop x)) s))
      (when x (princ " . " s) (princ (step-lisp-string x) s))
      (princ ")" s)
      (get-output-stream-string s)))
   (t (format nil "~S" x))))

(defun step-write-properties (pd name plist)
  "ユーザ定義属性: plist = ((key . value)...)。valueはLispで読める文字列にして書く"
  (when plist
    (let ((items (mapcar #'(lambda (kv)
                             (step-entity "DESCRIPTIVE_REPRESENTATION_ITEM(~A,~A)"
                                          (step-str (string-downcase (string (car kv))))
                                          (step-str (step-lisp-string (cdr kv)))))
                         plist)))
      (step-entity "PROPERTY_DEFINITION_REPRESENTATION(#~A,#~A)"
                   (step-entity "PROPERTY_DEFINITION(~A,'',#~A)" (step-str name) pd)
                   (step-entity "REPRESENTATION(~A,~A,#~A)" (step-str name) (step-refs items) *step-context*)))))

(defun step-write-instance (parent-pd parent-rep child-pd child-rep child-origin-axis coords name idx)
  "child部品をparent組立品にcoords(親の座標系での位置姿勢)で配置する"
  (let* ((nauo (step-entity "NEXT_ASSEMBLY_USAGE_OCCURRENCE(~A,~A,'',#~A,#~A,$)"
                            (step-str (format nil "~A" idx)) (step-str name) parent-pd child-pd))
         (pds (step-entity "PRODUCT_DEFINITION_SHAPE('Placement','Placement of an item',#~A)" nauo))
         (target (step-axis2-coords coords))
         (idt (step-entity "ITEM_DEFINED_TRANSFORMATION('','',#~A,#~A)" child-origin-axis target))
         (rr (step-entity "(REPRESENTATION_RELATIONSHIP('','',#~A,#~A)REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION(#~A)SHAPE_REPRESENTATION_RELATIONSHIP())"
                          child-rep parent-rep idt)))
    (step-entity "CONTEXT_DEPENDENT_SHAPE_REPRESENTATION(#~A,#~A)" rr pds)
    target))

;;; ---- 部品(link)の書き出し ----

(defun step-write-part (name bodies xform &key (desc "") properties (prop-name "eus-link"))
  "bodiesを1部品として書く。xformはbodyのworld頂点を部品座標系へ移す変換。
   bodyが1つなら部品(PRODUCT)に直接B-repを持たせ、複数なら各bodyを別部品にした
   サブアセンブリにする(1部品に複数ソリッドを入れるとFreeCAD等で色が付かないため。
   CADのツリーでも robot / link / body の階層で見える)。
   返り値 (pd rep origin-axis brep-ids)"
  (if (and (cdr bodies) (equal prop-name "eus-link"))
      ;; サブアセンブリ
      (let* ((pp (step-write-product name desc))
             (rep (step-reserve-id))
             (origin (step-axis2 #f(0 0 0) #f(0 0 1) #f(1 0 0)))
             (i 0) placements breps)
        (dolist (b bodies)
          (let* ((bname (if (send b :name) (format nil "~A" (send b :name)) (format nil "~A-body~A" name i)))
                 (sub (step-write-part bname (list b) xform :prop-name "eus-body"
                                       :properties (list (cons :eus-name (send b :name)) (cons :body-index i)))))
            (push (step-write-instance (car pp) rep (car sub) (cadr sub) (caddr sub) (make-coords) bname (incf i))
                  placements)
            (setq breps (append breps (cadddr sub)))))
        (step-entity-at rep "SHAPE_REPRESENTATION(~A,~A,#~A)"
                        (step-str name) (step-refs (cons origin (reverse placements))) *step-context*)
        (step-entity "SHAPE_DEFINITION_REPRESENTATION(#~A,#~A)" (cdr pp) rep)
        (step-write-properties (car pp) prop-name properties)
        (list (car pp) rep origin breps))
    (let* ((pp (step-write-product name desc))
           (origin (step-axis2 #f(0 0 0) #f(0 0 1) #f(1 0 0)))
           (breps (mapcar #'(lambda (b)
                              (let ((id (step-write-body b xform)))
                                (step-style-item id (step-body-color b))
                                id))
                          bodies))
           ;; 閉じたbodyだけならADVANCED_BREP、OPEN_SHELLを含むときは一般のSHAPE_REPRESENTATION
           (rep (step-entity "~A(~A,~A,#~A)"
                             (if (some #'step-open-body-p bodies) "SHAPE_REPRESENTATION" "ADVANCED_BREP_SHAPE_REPRESENTATION")
                             (step-str name) (step-refs (cons origin breps)) *step-context*)))
      (step-entity "SHAPE_DEFINITION_REPRESENTATION(#~A,#~A)" (cdr pp) rep)
      (step-write-properties (car pp) prop-name properties)
      (list (car pp) rep origin breps))))

(defun step-write-footer ()
  (when *step-styled-items*
    (step-entity "MECHANICAL_DESIGN_GEOMETRIC_PRESENTATION_REPRESENTATION('',~A,#~A)"
                 (step-refs (reverse *step-styled-items*)) *step-context*))
  (format *step-stream* "ENDSEC;~%END-ISO-10303-21;~%"))

(defmacro with-step-output (spec &rest body)
  ;; spec = (fname &rest header-args)  (EusLispのdefmacroは分配束縛できない)
  `(with-open-file
    (*step-stream* ,(car spec) :direction :output :if-exists :supersede)
    (let ((*step-id* 0) (*step-color-styles* nil) (*step-styled-items* nil)
          (*step-context* nil) (*step-product-context* nil) (*step-pd-context* nil))
      (step-write-header ,@spec)
      (step-write-context)
      (prog1 (progn ,@body)
        (step-write-footer)))))

;;; ---- robot-model のメタデータ ----

(defun step-coords-data (c)
  "coordinatesを (pos rot) のLispデータにする"
  (list (send c :worldpos) (send c :worldrot)))

(defun step-owner-link (c links)
  "cascaded-coords cがどのlinkにぶら下がっているか(親をたどる)"
  (let ((p c))
    (while (and p (not (memq p links))) (setq p (send p :parent)))
    p))

(defun step-relative-coords (c base)
  (send (send base :worldcoords) :transformation (send c :worldcoords)))

(defun step-collect-limbs (robot)
  "((limb link-indices end-coords-link-index end-coords-relcoords end-coords-name root-link-index) ...)
   linkは名前が重複することがある(kxrの平行リンク、sample-handの関節名など)のでlinksでの番号で書く"
  (let ((links (send robot :links)) ret)
    (when (derivedp robot robot-model)
      (dolist (limb (if (find-method robot :limbs) (send robot :limbs) '(:rarm :larm :rleg :lleg :head :torso)))
        (let* ((ls (send robot :limb limb nil))
               (ec (if (or (find-method robot :limbs)
                           (memq limb '(:rarm :larm :rleg :lleg :head :torso)))
                       (send robot :limb limb :end-coords)))
               (rl (send robot :limb limb :root-link))
               (ecl (and ec (step-owner-link ec links))))
          (when (and (consp ls) (every #'(lambda (l) (memq l links)) ls))
            (push (list limb (mapcar #'(lambda (l) (position l links)) ls)
                        (and ecl (position ecl links))
                        (and ecl (step-coords-data (step-relative-coords ec ecl)))
                        (and ec (send ec :name))
                        (and (memq rl links) (position rl links)))
                  ret)))))
    (nreverse ret)))

(defun step-collect-end-coords (robot)
  "end-coords-list (limb以外の:end-coords、closed-loopのattach-coords等) ((name link-index relcoords) ...)"
  (let ((links (send robot :links)) ret)
    (dolist (ec (if (derivedp robot cascaded-link) (robot . end-coords-list)))
      (let ((ecl (step-owner-link ec links)))
        (if ecl (push (list (send ec :name) (position ecl links) (step-coords-data (step-relative-coords ec ecl))) ret))))
    (nreverse ret)))

(defun step-num (x)
  "無限大の関節角制限(*inf*)は読み戻せるようにキーワードにする"
  (cond ((not (numberp x)) x) ((> x 1e30) :inf) ((< x -1e30) :-inf) (t x)))

(defun step-joint-properties (j links joints)
  (let ((ax (cdr (assoc 'axis (send j :slots)))))
    (list (cons :joint-name (send j :name))
          (cons :joint-index (position j joints))
          (cons :joint-class (send (class j) :name))
          (cons :joint-axis ax)
          (cons :joint-parent-link (send (send j :parent-link) :name))
          (cons :joint-parent-index (position (send j :parent-link) links))
          (cons :joint-min (step-num (send j :min-angle)))
          (cons :joint-max (step-num (send j :max-angle)))
          (cons :joint-max-velocity (send j :max-joint-velocity))
          (cons :joint-max-torque (send j :max-joint-torque))
          (cons :joint-angle (send j :joint-angle)))))

(defun step-set-zero-pose (robot)
  "全関節角0の姿勢(各関節のdefault-coords)にする。関節角の制限で0にできない関節があっても
   default-coordsを直接使うので正しく0の姿勢になる"
  (dolist (j (send robot :joint-list))
    (when (and (slot j (class j) 'default-coords) (send j :child-link))
      (send (send j :child-link) :replace-coords (slot j (class j) 'default-coords))))
  (send robot :worldcoords)
  (send-all (send robot :links) :worldcoords))

(defvar *step-pose-methods* '(:reset-pose :reset-manip-pose :init-pose :neutral))
(defun step-collect-poses (robot)
  "ロボットが持っている名前付き姿勢(:reset-pose等)のangle-vectorを集める"
  (let ((av (send robot :angle-vector)) r)
    (dolist (m *step-pose-methods*)
      (when (find-method robot m)
        (send robot m)
        (push (cons m (send robot :angle-vector)) r)
        (send robot :angle-vector av)))
    (nreverse r)))

;;; ---- メイン ----

(defun step-reserve-id () (incf *step-id*))
(defun step-entity-at (id fmt &rest args)
  "予約しておいたidでentityを書く(STEPは前方参照してよい)"
  (format *step-stream* "#~A=" id)
  (apply #'format *step-stream* fmt args)
  (format *step-stream* ";~%")
  id)

(defun dump-robot-step (robot fname &key (name (send robot :name)) (author "") (verbose t))
  "robot(cascaded-link / robot-model)をSTEPファイルfnameに書き出す。
   形状は全関節角0の姿勢で書き、元の関節角はメタデータ(angle-vector)に入れる"
  (unless (find-method robot :joint-list) ;; scene-model, bodyset, body ...
    (return-from dump-robot-step (dump-objects-step robot fname :name (or name (pathname-name fname)) :author author :verbose verbose)))
  (let* ((links (send robot :links))
         (joints (send robot :joint-list))
         (av (send robot :angle-vector))
         (name-str (format nil "~A" (or name "robot")))
         (nface 0) (nbody 0) named-poses)
    (setq named-poses (step-collect-poses robot))
    (step-set-zero-pose robot)
    (with-step-output
     (fname :description (format nil "EusLisp robot model ~A (winged-edge B-rep, mm)" name-str) :author author)
     (let* ((root (step-write-product name-str "robot assembly"))
            (root-rep (step-reserve-id))
            (root-origin (step-axis2 #f(0 0 0) #f(0 0 1) #f(1 0 0)))
            (root-inv (send (send robot :copy-worldcoords) :inverse-transformation))
            (placements nil) (idx 0))
       (dolist (l links)
         (let* ((lw (send l :copy-worldcoords))
                (xform (send lw :inverse-transformation))
                (bodies (remove-if #'step-degenerate-body-p
                                   (remove-if-not #'(lambda (b) (find-method b :faces)) (send l :bodies))))
                (j (find l joints :key #'(lambda (j) (send j :child-link))))
                (parent (send l :parent))
                (props (append
                        (list (cons :eus-name (send l :name))
                              (cons :link-index (position l links))
                              (cons :parent (if (memq parent links) (send parent :name) nil))
                              (cons :parent-index (if (memq parent links) (position parent links) nil))
                              (cons :body-names (send-all bodies :name))
                              (cons :weight (send l :weight))
                              (cons :centroid (l . acentroid))
                              (cons :inertia-tensor (send l :inertia-tensor)))
                        (if j (step-joint-properties j links joints))))
                (part (step-write-part (format nil "~A" (send l :name)) bodies xform
                                       :properties props :prop-name "eus-link")))
           (incf nbody (length bodies))
           (incf nface (apply #'+ (mapcar #'(lambda (b) (length (send b :faces))) bodies)))
           (push (step-write-instance (car root) root-rep (car part) (cadr part) (caddr part)
                                      (send (send root-inv :copy-worldcoords) :transform lw)
                                      (send l :name) (incf idx))
                 placements)
           (if verbose (format t ";; eus2step: link ~A bodies ~A~%" (send l :name) (length bodies)))))
       (step-entity-at root-rep "SHAPE_REPRESENTATION(~A,~A,#~A)"
                       (step-str name-str) (step-refs (cons root-origin (reverse placements))) *step-context*)
       (step-entity "SHAPE_DEFINITION_REPRESENTATION(#~A,#~A)" (cdr root) root-rep)
       (step-write-properties
        (car root) "eus-robot"
        (list (cons :eus-name name)
              (cons :robot-class (send (class robot) :name))
              (cons :links (send-all links :name))
              (cons :joint-list (send-all joints :name))
              (cons :angle-vector av)
              (cons :poses named-poses)
              (cons :limbs (step-collect-limbs robot))
              (cons :end-coords (step-collect-end-coords robot))))))
    (send robot :angle-vector av)
    (if verbose
        (format t ";; eus2step: wrote ~A (~A links, ~A joints, ~A bodies, ~A faces)~%"
                fname (length links) (length joints) nbody nface))
    fname))

(defun step-object-parts (obj)
  "物体をSTEPの部品のリスト ((name coords bodies) ...) にする"
  (cond
   ((and (find-method obj :links) (send obj :links))
    (mapcar #'(lambda (l) (list (send l :name) (send l :copy-worldcoords)
                                (remove-if-not #'(lambda (b) (find-method b :faces)) (send l :bodies))))
            (send obj :links)))
   ((derivedp obj scene-model) (mapcan #'step-object-parts (send obj :objects)))
   ((derivedp obj bodyset) (list (list (send obj :name) (send obj :copy-worldcoords) (send obj :bodies))))
   ((find-method obj :faces) (list (list (send obj :name) (send obj :copy-worldcoords) (list obj))))
   (t nil)))

(defun dump-objects-step (objs fname &key (name (pathname-name fname)) (author "") (verbose t))
  "body/bodyset/cascaded-link/scene-model(irteus/demo/scene.l等)のリストを、関節のない
   組立品としてSTEPに書き出す。各部品はその物体の座標系で書き、組立品に配置する"
  (if (atom objs) (setq objs (list objs)))
  (let ((parts (mapcan #'step-object-parts objs)) (idx 0))
    (with-step-output
     (fname :description (format nil "EusLisp objects ~A (winged-edge B-rep, mm)" name) :author author)
     (let* ((root (step-write-product (format nil "~A" name) "assembly"))
            (root-rep (step-reserve-id))
            (root-origin (step-axis2 #f(0 0 0) #f(0 0 1) #f(1 0 0)))
            placements)
       (dolist (p parts)
         (let* ((bodies (remove-if #'step-degenerate-body-p (elt p 2)))
                (part (when bodies
                        (send-all bodies :worldcoords)
                        (step-write-part (format nil "~A" (or (elt p 0) (format nil "part~A" (1+ idx)))) bodies
                                         (send (elt p 1) :inverse-transformation)
                                         :prop-name "eus-link"
                                         :properties (list (cons :eus-name (elt p 0))
                                                           (cons :link-index idx)
                                                           (cons :body-names (send-all bodies :name)))))))
           (when part
             (push (step-write-instance (car root) root-rep (car part) (cadr part) (caddr part)
                                        (elt p 1) (or (elt p 0) "") (incf idx))
                   placements))))
       (step-entity-at root-rep "SHAPE_REPRESENTATION(~A,~A,#~A)"
                       (step-str (format nil "~A" name)) (step-refs (cons root-origin (reverse placements))) *step-context*)
       (step-entity "SHAPE_DEFINITION_REPRESENTATION(#~A,#~A)" (cdr root) root-rep)))
    (if verbose (format t ";; eus2step: wrote ~A (~A parts)~%" fname idx))
    fname))

(defun dump-bodies-step (bodies fname &key (name (pathname-name fname)) (author ""))
  "bodyのリスト(またはbodyset)を1部品のSTEPとして書き出す(座標はworld)"
  (if (derivedp bodies bodyset) (setq bodies (send bodies :bodies)))
  (if (atom bodies) (setq bodies (list bodies)))
  (setq bodies (remove-if #'step-degenerate-body-p bodies))
  (with-step-output
   (fname :description (format nil "EusLisp bodies ~A (winged-edge B-rep, mm)" name) :author author)
   (step-write-part (format nil "~A" name) bodies (make-coords) :prop-name "eus-link"
                    :properties (list (cons :eus-name name) (cons :link-index 0)
                                      (cons :body-names (send-all bodies :name)))))
  fname)

(defun kxr-robot-to-step (name &key (outfile nil) (dir (format nil "~A/stps" *eus2step-dir*)) (verbose t))
  "make-kxr-robot \"name\" :model nil で作ったwinged-edgeモデルをSTEPにする"
  (unless (fboundp 'make-kxr-robot) (require :rcb4robots))
  (let ((r (make-kxr-robot name :model nil :viewer nil :ri nil)))
    (unless outfile
      (unless (probe-file dir) (unix:mkdir dir #o755))
      (setq outfile (format nil "~A/~A.stp" dir name)))
    (dump-robot-step r outfile :name name :verbose verbose)))

(provide :eus2step)
