// ===============================================
// אתחול SCORM וניהול מחזור חיים
// ===============================================

// משתנה גלובלי למעקב אחר חיבור SCORM
// SCORM = תקן לתקשורת בין קורסים דיגיטליים למערכות LMS (מערכות ניהול למידה)
let isScormConnected = false;

// DOMContentLoaded - Event שמופעל כשכל ה-HTML נטען והמסמך מוכן
// זה מבטיח שהקוד ירוץ רק אחרי שהדף נטען במלואו
document.addEventListener('DOMContentLoaded', function () {
    // Guard clause - בדיקה אם ספריית SCORM זמינה
    // pipwerks הוא wrapper (עטיפה) פופולרי לעבודה עם SCORM
    if (!window.pipwerks || !pipwerks.SCORM) {
        console.warn('[SCORM] Wrapper not found.');
        return;
    }

    // אתחול חיבור ל-LMS - פותח "שיחה" עם מערכת הלמידה
    // init() מחזיר true אם החיבור הצליח, false אם נכשל
    isScormConnected = pipwerks.SCORM.init();

    if (!isScormConnected) {
        console.error('[SCORM] init() failed.');
        return;
    }

    console.log('[SCORM] Connected successfully!');
});

// beforeunload - Event שמופעל לפני שהדפדפן סוגר/רענן את הדף
// חשוב מאוד לשמירת נתונים לפני סגירה פתאומית
window.addEventListener('beforeunload', saveAndCloseSession);

// פונקציה לשמירה וסגירת Session
function saveAndCloseSession() {
    if (isScormConnected) {
        // save() - שומר את כל הנתונים שנשלחו ל-LMS עד כה
        pipwerks.SCORM.save();
        // quit() - סוגר את החיבור בצורה נקייה ומסודרת
        pipwerks.SCORM.quit();
    }
}

/* -----------------------------------------
   תקשורת עם LMS
   ----------------------------------------- */

// פונקציה לשליחת מקבץ אינטראקציות (תשובות) ל-LMS
// interactions = מערך של אובייקטים שמכילים מידע על כל תשובה של הסטודנט
function sendInteractionsBatchToLMS(interactions) {
    if (isScormConnected) {
        // בדיקת תקינות - האם זה מערך עם תוכן
        if (!Array.isArray(interactions) || interactions.length === 0) {
            return;
        }

        const scorm = pipwerks.SCORM;

        // קורא את מספר האינטראקציות הקיימות מה-LMS
        // cmi.interactions._count = נתיב SCORM סטנדרטי לספירת אינטראקציות
        // parseInt ממיר מחרוזת למספר שלם, 10 = בסיס עשרוני
        let i = parseInt(scorm.get('cmi.interactions._count') || '0', 10);

        // בדיקת תקינות המספר - האם זה באמת מספר סופי
        if (!Number.isFinite(i)) i = 0;

        // לולאה שעוברת על כל אינטראקציה ושולחת אותה ל-LMS
        interactions.forEach((it) => {
            // בניית הנתיב הבסיסי לאינטראקציה הנוכחית
            // למשל: cmi.interactions.0, cmi.interactions.1 וכו'
            const base = `cmi.interactions.${i}`;

            // שליחת כל השדות הנדרשים ל-LMS בנתיבים מוגדרים
            scorm.set(`${base}.id`, it.id); // מזהה ייחודי של השאלה
            scorm.set(`${base}.type`, it.type); // סוג השאלה (choice, fill-in וכו')
            scorm.set(`${base}.student_response`, it.student_response); // תשובת הסטודנט
            scorm.set(`${base}.result`, it.result); // תוצאה: correct/wrong/neutral
            scorm.set(`${base}.correct_responses.0.pattern`, it.correct_responses); // התשובה הנכונה

            i += 1; // עובר לאינדקס הבא
        });

        // שמירה סופית של כל הנתונים שנשלחו
        scorm.save();
    }
}

// פונקציה לחישוב הציון הסופי על בסיס האינטראקציות
// מחשבת אחוז הצלחה מכל התשובות המדורגות
function calculateFinalScore(interactions) {
    // בדיקת תקינות - האם זה מערך ויש בו פריטים
    if (!Array.isArray(interactions) || !interactions.length) return 0;

    // סינון - רק שאלות שמקבלות ציון (לא שאלות פתוחות עם result='neutral')
    const graded = interactions.filter(it => it && (it.result === 'correct' || it.result === 'wrong'));

    const total = graded.length; // סך כל השאלות המדורגות

    // ספירת תשובות נכונות באמצעות reduce
    // reduce עובר על המערך ומצבר ערך - כאן סופר כמה תשובות נכונות
    // acc = accumulator (מצטבר), it = item נוכחי
    const correct = graded.reduce((acc, it) => acc + (it.result === 'correct' ? 1 : 0), 0);

    // חישוב אחוז - עיגול למספר שלם
    // (נכונות / סה"כ) * 100 = אחוז
    const score = total > 0 ? Math.round((correct / total) * 100) : 0;

    return score;
}

// פונקציה לסיום והגשה סופית של החידון
// זו הפונקציה שמסיימת את כל התהליך ושולחת הכל ל-LMS
function finalizeAndCloseLMSConnection() {
    if (isScormConnected) {
        // נעילת כפתור מיד למניעת לחיצות כפולות (double-click prevention)
        setFinalizeDisabled(true);

        // בדיקה שיש אינטראקציות לשלוח
        if (!Array.isArray(quizInteractionsBatch) || quizInteractionsBatch.length === 0) {
            console.warn('[Finalize] No interactions batch found. Run the check step first.');
            return;
        }

        // פתיחת Modal עם אנימציית "טוען..."
        showModal('modal-submit');

        const interactions = quizInteractionsBatch;
        const score = calculateFinalScore(interactions);

        console.log('[SCORM Finalize] Calculated score:', score);

        // הגדרת טווח הציון (min, max, raw)
        // SCORM דורש הגדרה מפורשת של הטווח לצורך רישום תקין
        pipwerks.SCORM.set('cmi.core.score.min', '0');
        pipwerks.SCORM.set('cmi.core.score.max', '100');
        pipwerks.SCORM.set('cmi.core.score.raw', String(score)); // הציון בפועל

        // הגדרת ציון מעבר - threshold (סף)
        const passingScore = 60;
        let status = 'completed'; // ברירת מחדל - סיים

        // קביעת סטטוס לפי הציון
        if (score >= passingScore) {
            status = 'passed'; // עבר בהצלחה
        } else {
            status = 'failed'; // נכשל
        }

        console.log('[SCORM Finalize] Setting status to:', status);

        // הגדרת הסטטוס הסופי ב-LMS
        // cmi.core.lesson_status = שדה סטנדרטי ב-SCORM לסטטוס השלמת השיעור
        pipwerks.SCORM.set('cmi.core.lesson_status', status);

        // שמירה מפורשת - מוודא שהסטטוס נשמר
        const saveResult = pipwerks.SCORM.save();
        console.log('[SCORM Finalize] Save result:', saveResult);

        // הגדרת exit mode - איך הסטודנט יצא
        // logout = יציאה רגילה מהקורס
        pipwerks.SCORM.set('cmi.core.exit', 'logout');
        pipwerks.SCORM.save();

        // setTimeout - השהיה קצרה לפני סגירה (150 מילישניות = 0.15 שניות)
        // נותן ל-LMS זמן לעבד ולשמור את כל הנתונים
        setTimeout(() => {
            // סגירת החיבור בצורה סופית
            const quitResult = pipwerks.SCORM.quit();
            console.log('[SCORM Finalize] Quit result:', quitResult);

            // החלפת המצב ב-Modal מ"טוען" ל"הצלחה"
            const modalEl = document.getElementById('modal-submit');
            if (modalEl) {
                const loadingState = modalEl.querySelector('#state-loading');
                const successState = modalEl.querySelector('#state-success');

                // הסתרה/הצגה של המצבים השונים
                // d-none = Bootstrap class להסתרת אלמנט
                if (loadingState) loadingState.classList.add('d-none');
                if (successState) successState.classList.remove('d-none');
            }
        }, 150);
    } else {
        // מצב Preview - אין חיבור ל-LMS
        // זה קורה כשפותחים את הקורס ישירות בדפדפן בלי LMS
        alert('⚠️ המערכת אינה מחוברת למערכת ה-LMS\n\nהתשובות שלך נבדקו אך לא נשלחו למערכת הלמידה.\n\nזהו מצב תצוגה מקדימה בלבד.');
        console.warn('[Finalize] Cannot submit - not connected to LMS');
    }
}

/* =========================================
   Modal helpers
   ========================================= */

// פונקציה להצגת Modal (חלון קופץ)
// id = המזהה של אלמנט ה-Modal ב-HTML
function showModal(id) {
    // בדיקה שספריית Bootstrap זמינה
    // Bootstrap = ספריית CSS/JS פופולרית שמספקת רכיבי UI מוכנים
    if (!window.bootstrap) {
        console.warn('Bootstrap not loaded');
        return;
    }

    // מציאת האלמנט לפי ID
    const el = document.getElementById(id);
    if (!el) {
        console.warn(`Modal ${id} not found`);
        return;
    }

    // יצירה או הבאה של instance קיים של Modal
    // getOrCreateInstance = פונקציה של Bootstrap שמחזירה instance קיים או יוצרת חדש
    const inst = bootstrap.Modal.getOrCreateInstance(el);
    inst.show(); // הצגת ה-Modal
}

// פונקציה להפעלה/השבתה של כפתור הגשה
// isDisabled = boolean - true להשבתה, false להפעלה
function setFinalizeDisabled(isDisabled) {
    const btn = document.getElementById('btn-finalize');
    if (!btn) return;

    if (isDisabled) {
        btn.disabled = true; // השבתת הכפתור - לא ניתן ללחוץ עליו
        btn.setAttribute('aria-disabled', 'true'); // נגישות - מסמן לקוראי מסך שהכפתור מושבת
    } else {
        btn.disabled = false; // הפעלת הכפתור
        btn.removeAttribute('aria-disabled');
    }
}

/* =========================================
   Navigation - נגישות מקלדת
   ========================================= */

// פונקציה להצגה/הסתרה של תפריט ניווט (hamburger menu)
// משמש בעיקר למובייל - תפריט שמתקפל ונפתח
function toggleNav() {
    const nav = document.getElementById("main-nav");
    const btn = document.getElementById("nav-button");

    // toggle - מחליף בין הסתרה להצגה
    // אם הקלאס קיים - מסיר אותו, אם לא קיים - מוסיף אותו
    // מחזיר true אם הקלאס נוסף, false אם הוסר
    const isHidden = nav.classList.toggle("hide-mobile");

    // עדכון aria-expanded לנגישות
    // aria-expanded מספר לקוראי מסך אם התפריט פתוח או סגור
    if (btn) {
        btn.setAttribute('aria-expanded', !isHidden);
    }

    // אם התפריט נפתח - מעביר focus לכפתור הסגירה
    // זה שיפור ב-UX - מקל על ניווט במקלדת
    if (!isHidden) {
        const closeBtn = document.getElementById("close-nav-button");
        if (closeBtn) {
            // setTimeout קצר כדי לתת לאנימציה של הפתיחה להסתיים
            setTimeout(() => closeBtn.focus(), 100);
        }
    }
}

// Event listener למקלדת - סגירה עם ESC
// זה תקן נפוץ ב-UI - ESC סוגר חלונות/תפריטים
document.addEventListener('keydown', function(e) {
    // בדיקה אם לחצו על מקש ESC
    if (e.key === 'Escape') {
        const nav = document.getElementById("main-nav");
        // בדיקה אם התפריט פתוח (אין לו את הקלאס hide-mobile)
        if (nav && !nav.classList.contains("hide-mobile")) {
            toggleNav(); // סגירת התפריט
            // החזרת focus לכפתור הפתיחה - UX טוב
            // כך המשתמש יודע איפה הוא נמצא אחרי הסגירה
            const openBtn = document.getElementById("nav-button");
            if (openBtn) openBtn.focus();
        }
    }
});

/* =========================================
   Pioneers Data & Display
   ========================================= */

// מערך המכיל מידע על כל החלוצים
// כל אובייקט מייצג חלוץ אחד עם כל הפרטים שלו
const pioneers = [
    {
        id: 1, // מזהה ייחודי
        name: "פרנץ ויינריך",
        img: "images/FranchVein.png", // נתיב לתמונה
        bio: // ביוגרפיה - טקסט ארוך
            "זוכה ״פרס עיפרון הזהב״, היה מהמאיירים שתיעדו את סיפור הקמת המדינה מקרוב.\n\n" +
            "את דרכו החל עוד כניצול שואה במחנות המעצר בקפריסין, ומשם המשיך לתיעוד רציף של המציאות הישראלית המתהווה.\n\n" +
            "כמאייר בעיתונים ״דבר״ ו״על המשמר״ שילב רגישות אנושית עם דיוק עיתונאי, והותיר גוף עבודה רחב המתאר את המעבר מהחורבן באירופה אל חיי השגרה בארץ החדשה.",
        moreUrl: "https://he.wikipedia.org/wiki/%D7%A4%D7%A8%D7%A5_%D7%95%D7%99%D7%99%D7%A0%D7%A8%D7%99%D7%9A" // קישור למידע נוסף
    },
    {
        id: 2,
        name: "פרידל שטרן",
        img: "images/FridelStr.png",
        bio:
            "האישה החלוצה היחידה. מחלוצות הקריקטורה הישראלית וזוכת פרס דוש.\n\n" +
            "הציבה מראה הומוריסטית ואוהבת לחברה הישראלית, לעיתים תוך שהיא מתחפשת לדמויות שונות כדי לחוש את \"השטח\".\n\n" +
            "בין שירותה בצבא הבריטי להוראה ב\"בצלאל\", היא פיתחה שפה גרפית ייחודית ואופטימית, " +
            "והותירה חותם תרבותי עמוק תחת החתימה המוכרת של שמה ולצידו כוכב.",
        moreUrl: "https://he.wikipedia.org/wiki/%D7%A4%D7%A8%D7%99%D7%93%D7%9C_%D7%A9%D7%98%D7%A8%D7%9F"
    },
    {
        id: 3,
        name: "יעקב פרקש (זאב)",
        img: "images/JacobFarkash.png",
        bio:
            "הקריקטוריסט המיתולוגי של עיתון ״הארץ״ וחתן פרס ישראל, ליווה את חיי המדינה בציוריו במשך עשרות שנים.\n\n" +
            "ניחן ביכולת נדירה לצמצם מצבים פוליטיים מורכבים לדימויים פשוטים והפך את מנהיגי התקופה לדמויות איקוניות ובלתי נשכחות.\n\n" +
            "כניצול שואה, הביא לעבודתו מבט אנושי, חד ורגיש, ונחשב לאחד המתעדים החשובים והאהובים בתולדות הקריקטורה הישראלית.",
        moreUrl: "https://he.wikipedia.org/wiki/%D7%96%D7%90%D7%91_(%D7%A7%D7%A8%D7%99%D7%A7%D7%98%D7%95%D7%A8%D7%99%D7%A1%D7%98)"
    },
    {
        id: 4,
        name: "קריאל גרדוש (דוש)",
        img: "images/KarielGardosh.jpg",
        bio:
            "המאייר המיתולוגי של עיתון ״מעריב״ ויוצרו של ״שרוליק״- דמות הצבר עם כובע הטמבל והסנדלים, שהפכה לאחד הסמלים המזוהים ביותר עם ישראל.\n\n" +
            "כניצול שואה שעלה מהונגריה, הצליח לזקק בקריקטורות את רוח התקופה ואת מאבקי המדינה שהוקמה,\n\n" +
            "ולהפוך ממהגר חדש לפרשן חד שעיצב את הדימוי העצמי הישראלי לדורות.",
        moreUrl: "https://he.wikipedia.org/wiki/%D7%93%D7%95%D7%A9"
    },
    {
        id: 5,
        name: "יוסף מרדכי בס",
        img: "images/YosefBas.png",
        bio:
            "אדריכל בהכשרתו ומאייר של עיתון ״הארץ״. העלה את הקריקטורה העברית לדרגת אמנות במדורו הידוע ״הימים הללו״.\n\n" +
            "בקו עשיר ומלא פרטים תיעד בזמן אמת את דרמת הקמת המדינה, את דמותו של בן־גוריון ואת רוח התקופה.\n\n" +
            "יצירתו הותירה תיעוד חזותי מרגש של האווירה, הנופים והאירועים שעיצבו את היישוב העברי.",
        moreUrl: "https://he.wikipedia.org/wiki/%D7%99%D7%95%D7%A1%D7%A3_%D7%91%D7%A1"
    },
    {
        id: 6,
        name: "שמואל כץ",
        img: "images/ShmuelKatz.jpg",
        bio:
            "ניצול שואה וחבר קיבוץ געתון, היה מהמאיירים שעיצבו את ילדותה של ישראל.\n\n" +
            "העניק פנים לגיבורי ״חסמב״ה״ ולדיירי ״דירה להשכיר״, ויצר שפה חזותית קלילה, שובבה ואופטימית.\n\n" +
            "בשילוב של הומור ותיעוד היסטורי, עבודתו עיצבה את הדמיון והזיכרון של דורות שלמים.",
        moreUrl: "https://he.wikipedia.org/wiki/%D7%A9%D7%9E%D7%95%D7%90%D7%9C_%D7%9B%D7%A5_(%D7%A6%D7%99%D7%99%D7%A8)"
    },
    {
        id: 7,
        name: "אריה נבון",
        img: "images/ArieNavon.jpg",
        bio:
            "חתן פרס ישראל ואחד מחלוצי האיור בארץ, ליווה את המדינה בעשרות שנות יצירה בקו מדויק ונקי שפורסם בעיתון ״דבר״.\n\n" +
            "יצירתו התרחבה גם אל מחוץ לדפי העיתון—כמעצב תפאורות פורץ דרך וכשותף היצירתי של לאה גולדברג.\n\n" +
            "כך הצליח להשאיר חותם בלתי נשכח על התרבות העברית.",
        moreUrl: "https://he.wikipedia.org/wiki/%D7%90%D7%A8%D7%99%D7%94_%D7%A0%D7%91%D7%95%D7%9F"
    },
];

// פונקציה שבונה את כרטיסי החלוצים ב-DOM
// DOM = Document Object Model - הייצוג של המסמך ב-JavaScript
function buildPioneersCards() {
    // מציאת רשימת ה-ul שבה נציג את הכרטיסים
    const ul = document.getElementById("pioneersList");
    if (!ul) return; // אם הרשימה לא קיימת - יציאה

    // ניקוי התוכן הקיים - מוודא שנתחיל מרשימה ריקה
    ul.innerHTML = "";

    // לולאה על כל חלוץ במערך
    // forEach עובר על כל פריט במערך ומפעיל עליו פונקציה
    pioneers.forEach((p) => {
        // יצירת אלמנט li (list item) לכל חלוץ
        const li = document.createElement("li");
        li.id = `li_${p.id}`; // מזהה ייחודי עם prefix
        li.setAttribute('role', 'listitem'); // נגישות - מסמן שזה פריט ברשימה

        // יצירת תמונה
        const img = document.createElement("img");
        img.src = p.img; // נתיב לתמונה
        img.alt = `תמונה של ${p.name}`; // נגישות - תיאור התמונה לקוראי מסך

        // יצירת כותרת (heading)
        const title = document.createElement("h3");
        title.textContent = p.name; // הצבת שם החלוץ

        // יצירת כפתור "לסיפור המלא"
        const btn = document.createElement("button");
        btn.type = "button"; // מפורש שזה כפתור רגיל ולא submit
        btn.textContent = "לסיפור המלא"; // טקסט הכפתור
        // data attributes של Bootstrap למודל - מקשרים את הכפתור ל-Modal
        btn.setAttribute("data-bs-toggle", "modal"); // Bootstrap יודע לפתוח Modal
        btn.setAttribute("data-bs-target", "#pioneerModal"); // איזה Modal לפתוח
        btn.setAttribute("data-pioneer-id", String(p.id)); // שמירת ה-ID לשימוש מאוחר יותר
        btn.setAttribute("aria-label", `קרא עוד על ${p.name}`); // נגישות - תיאור מפורט

        // הוספת כל האלמנטים ל-li
        // appendChild מוסיף אלמנט כילד של אלמנט אחר
        li.appendChild(img);
        li.appendChild(title);
        li.appendChild(btn);

        // הוספת ה-li לרשימה ה-ul
        ul.appendChild(li);
    });
}

/* =========================================
   Search & Filter
   ========================================= */

// פונקציה לנירמול טקסט - הופך אותו לפורמט אחיד לצורך השוואה
// חשוב לחיפוש - מבטל בעיות של אותיות גדולות/קטנות ורווחים
function normalizeText(text) {
    return String(text) // ממיר לטקסט (למקרה שזה לא string)
        .trim() // הסרת רווחים מההתחלה והסוף
        .toLowerCase() // הפיכה לאותיות קטנות
        .replace(/\s+/g, " "); // החלפת כמה רווחים ברצף ברווח אחד בלבד
    // regex: \s+ = רווח אחד או יותר, g = global (כל המופעים)
}

// פונקציה להצגה/הסתרה של כרטיס
function setCardVisibility(cardElement, shouldShow) {
    // toggle מוסיף/מסיר את הקלאס לפי הפרמטר השני
    // !shouldShow = אם shouldShow הוא true, toggle יסיר את is-hidden
    cardElement.classList.toggle("is-hidden", !shouldShow);
    cardElement.setAttribute('aria-hidden', !shouldShow); // נגישות - מסתיר מקוראי מסך
}

// פונקציה לסינון החלוצים לפי שם
// מסננת את הכרטיסים לפי מה שהמשתמש הקליד בשדה החיפוש
function filterPioneersByName() {
    const ul = document.getElementById("pioneersList");

    // בדיקה אם הרשימה קיימת, אם לא - בניה שלה
    // זה מטפל במקרה שהחיפוש מופעל לפני שהרשימה נבנתה
    if (!ul || ul.children.length === 0) {
        console.warn("הרשימה עדיין לא נבנתה - בונה עכשיו");
        buildPioneersCards();
    }

    // קריאת ערך החיפוש מהשדה וניקוי שלו
    const inputEl = document.getElementById("searchInput");
    const query = normalizeText(inputEl ? inputEl.value : "");

    console.log("Filtering by:", query);

    // מציאת כל הכרטיסים (כל ה-li בתוך ה-ul)
    // querySelectorAll מחזיר NodeList של כל האלמנטים שמתאימים לסלקטור
    const cards = document.querySelectorAll("#pioneersList > li");
    let visibleCount = 0; // ספירה של כרטיסים גלויים

    // לולאה על כל כרטיס
    cards.forEach((li) => {
        // מציאת שם החלוץ בתוך הכרטיס
        const titleEl = li.querySelector("h3");
        const nameText = normalizeText(titleEl ? titleEl.textContent : "");

        // בדיקת התאמה - האם השם מכיל את מה שחיפשו
        // אם השדה ריק (query === "") - מציג הכל
        // includes בודק אם חרוזת מכילה חרוזת אחרת
        const isMatch = (query === "") || nameText.includes(query);

        // הצגה/הסתרה של הכרטיס בהתאם להתאמה
        setCardVisibility(li, isMatch);
        if (isMatch) visibleCount++; // ספירה של כרטיסים גלויים
    });

    console.log(`Found ${visibleCount} out of ${cards.length} pioneers`);

    // הכרזה לקורא מסך על התוצאות
    announceSearchResults(visibleCount, cards.length);
}

// פונקציה להכרזה על תוצאות החיפוש (נגישות)
// מעדכנת טקסט שקוראי מסך יקראו למשתמש
function announceSearchResults(visible, total) {
    const statusEl = document.getElementById('search-status');
    if (!statusEl) return;

    // עדכון הטקסט בהתאם למצב
    if (visible === total) {
        // כל החלוצים מוצגים
        statusEl.textContent = `מציג את כל ${total} החלוצים`;
    } else if (visible === 0) {
        // לא נמצאו תוצאות
        statusEl.textContent = 'לא נמצאו תוצאות';
    } else {
        // חלק מהחלוצים מוצגים
        statusEl.textContent = `נמצאו ${visible} מתוך ${total} חלוצים`;
    }
}

// פונקציה לקישור אירועי החיפוש
// מחברת את שדה החיפוש לפונקציה שמבצעת את הסינון
function bindSearchEvents() {
    const inputEl = document.getElementById("searchInput");
    const formEl = document.querySelector(".hero-search");

    // מניעת שליחה של הטופס (אין צורך בשליחת form כאן)
    // preventDefault מונע את התנהגות ברירת המחדל
    if (formEl) {
        formEl.addEventListener("submit", function(e) {
            e.preventDefault(); // עוצר את שליחת הטופס
            return false;
        });
    }

    // האזנה לכל שינוי בשדה החיפוש
    // input event מופעל בכל פעם שהערך משתנה (כל תו שמוקלד/נמחק)
    if (inputEl) {
        inputEl.addEventListener("input", function(e) {
            console.log("Searching for:", inputEl.value);
            filterPioneersByName(); // הפעלת הסינון
        });
    }
}

/* =========================================
   Modal Events
   ========================================= */

// פונקציה למילוי ה-Modal בפרטי החלוץ
// pioneerId = המזהה של החלוץ שרוצים להציג
function fillPioneerModal(pioneerId) {
    // מציאת החלוץ במערך לפי ID
    // find מחזיר את הפריט הראשון שמקיים את התנאי
    const pioneer = pioneers.find(p => p.id === pioneerId);
    if (!pioneer) return; // אם לא נמצא - יציאה

    // מציאת אלמנטים ב-Modal
    const titleEl = document.getElementById("pioneerModalLabel");
    const imgEl = document.getElementById("modalImg");
    const textEl = document.getElementById("modalText");
    const linkEl = document.getElementById("modalMoreLink");

    // עדכון התוכן של כל אלמנט
    if (titleEl) titleEl.textContent = pioneer.name;

    if (imgEl) {
        imgEl.src = pioneer.img;
        imgEl.alt = `תמונה של ${pioneer.name}`;
    }

    if (textEl) textEl.textContent = pioneer.bio || "";

    // עדכון הקישור או הסתרתו אם לא קיים
    if (linkEl) {
        if (pioneer.moreUrl && pioneer.moreUrl.trim() !== "") {
            linkEl.href = pioneer.moreUrl.trim();
            linkEl.style.display = "inline-block"; // הצגת הקישור
            linkEl.setAttribute('aria-label', `קישור למידע נוסף על ${pioneer.name} באתר ויקיפדיה`);
        } else {
            linkEl.style.display = "none"; // הסתרת הקישור
        }
    }
}

// פונקציה לקישור אירועי ה-Modal
// מקשרת את פתיחת ה-Modal לפונקציה שממלאת אותו בתוכן
function bindModalEvents() {
    const modalEl = document.getElementById("pioneerModal");
    if (!modalEl) return;

    // האזנה לאירוע הפתיחה של ה-Modal
    // show.bs.modal = אירוע של Bootstrap שמופעל לפני שה-Modal נפתח
    modalEl.addEventListener("show.bs.modal", (event) => {
        // מציאת הכפתור שהפעיל את ה-Modal
        // relatedTarget = האלמנט שהפעיל את האירוע (הכפתור שלחצו עליו)
        const triggerBtn = event.relatedTarget;
        // קריאת ה-ID מה-data attribute
        const idStr = triggerBtn ? triggerBtn.getAttribute("data-pioneer-id") : null;
        const pioneerId = Number(idStr); // המרה למספר

        // מילוי ה-Modal בנתונים של החלוץ
        fillPioneerModal(pioneerId);
    });
}

/* =========================
   Quiz: validation + grading + feedback
   ========================= */

// משתנה גלובלי לשמירת תשובות החידון
// יכיל מערך של אינטראקציות שישלח ל-LMS
let quizInteractionsBatch = [];

// פונקציה לקישור אירועי החידון
// מקשרת את כפתורי החידון לפונקציות המתאימות
function bindQuizEvents() {
    const form = document.getElementById("quiz-form");
    if (!form) return;

    // האזנה לשליחת הטופס (כפתור "בדוק תשובות")
    // submit event מופעל כשמגישים טופס
    form.addEventListener("submit", handleQuizSubmit);
    // האזנה לאיפוס הטופס (כפתור "נקה")
    // reset event מופעל כשמאפסים טופס
    form.addEventListener("reset", handleQuizReset);
}

// פונקציה לטיפול בשליחת החידון
// זו הפונקציה שבודקת את התשובות ושולחת אותן ל-LMS
function handleQuizSubmit(e) {
    e.preventDefault(); // מניעת שליחת form רגילה (שמרעננת את הדף)

    const form = e.currentTarget; // הטופס שהופעל

    // בדיקת תקינות - האם כל השדות החובה מולאו
    const okRequired = validateQuizRequired(form);
    if (!okRequired) return; // אם לא תקין - יציאה מהפונקציה

    // ניקוי משוב קודם (מודעות שגיאה/הצלחה מבדיקה קודמת)
    clearAllQuizFeedback(form);

    // ציון התשובות ושמירה במשתנה גלובלי
    quizInteractionsBatch = gradeQuiz(form);
    // שליחה ל-LMS
    sendInteractionsBatchToLMS(quizInteractionsBatch);
    // הפעלת כפתור ההגשה הסופית
    setFinalizeDisabled(false);

    // הכרזה לקורא מסך שהבדיקה הושלמה
    announceQuizCheck();
}

// פונקציה להכרזה על בדיקת החידון (נגישות)
// יוצרת הודעה שקוראי מסך יקראו
function announceQuizCheck() {
    // הסרת הכרזה קודמת אם קיימת
    const existing = document.getElementById('quiz-announce');
    if (existing) existing.remove();

    // יצירת אלמנט חדש להכרזה
    const announce = document.createElement('div');
    announce.id = 'quiz-announce';
    announce.setAttribute('role', 'status'); // נגישות - סוג האלמנט
    announce.setAttribute('aria-live', 'assertive'); // נגישות - הכרזה מיידית וחשובה
    announce.className = 'visually-hidden'; // מוסתר מהעין אבל נקרא על ידי screen reader
    announce.textContent = 'החידון נבדק. עיין בתוצאות מטה.';

    document.body.appendChild(announce);
}

// פונקציה לטיפול באיפוס החידון
// מנקה הכל ומאפסת את המצב
function handleQuizReset(e) {
    const form = e.currentTarget;

    // setTimeout(0) - מבטיח שהניקוי יקרה אחרי שהדפדפן מאפס את השדות
    // זה נקרא "defer" - דוחה את הביצוע לסוף התור
    setTimeout(() => {
        clearAllQuizFeedback(form); // ניקוי הודעות משוב
        quizInteractionsBatch = []; // איפוס מערך התשובות
        setFinalizeDisabled(true); // נעילת כפתור ההגשה הסופית
    }, 0);
}

// פונקציה לבדיקת שכל השדות החובה מולאו
// מחזירה true אם הכל תקין, false אם יש בעיה
function validateQuizRequired(form) {
    // checkValidity() - פונקציה מובנית של הדפדפן
    // בודקת את כל השדות עם required, pattern וכו'
    if (!form.checkValidity()) {
        // מציאת השדה הלא תקין הראשון
        const firstInvalid = form.querySelector(":invalid");
        if (firstInvalid) {
            firstInvalid.focus({ preventScroll: false }); // מעבר focus לשדה
            firstInvalid.scrollIntoView({ behavior: "smooth", block: "center" }); // גלילה חלקה לשדה
        }
        form.reportValidity(); // הצגת הודעות שגיאה מובנות של הדפדפן
        return false;
    }

    // בדיקה מיוחדת לשאלה 2 (checkboxes) - לפחות אחד מסומן
    // הדפדפן לא יודע לבדוק "לפחות אחד" בצ'קבוקסים, אז אנחנו בודקים ידנית
    const q2Checked = form.querySelectorAll('input[name="q2"]:checked').length;
    if (q2Checked === 0) {
        // מציאת האזור של שאלה 2
        // closest מחפש את ההורה הקרוב ביותר שמתאים לסלקטור
        const q2Article = document.getElementById("q2-title")?.closest("article");
        if (q2Article) {
            // הצגת הודעת שגיאה
            setQuizFeedback(q2Article, false, "יש לבחור לפחות אפשרות אחת בשאלה זו.");
            // גלילה לשאלה ומעבר focus
            q2Article.scrollIntoView({ behavior: "smooth", block: "center" });
            const firstCheckbox = q2Article.querySelector('input[name="q2"]');
            if (firstCheckbox) firstCheckbox.focus();
        }
        return false;
    }

    return true; // הכל תקין
}

// פונקציה לציון החידון - בודקת כל שאלה ומחזירה מערך של אינטראקציות
// זו הפונקציה המרכזית שמבצעת את כל הבדיקה
function gradeQuiz(form) {
    const interactions = []; // מערך שיכיל את כל האינטראקציות

    // אובייקט עם התשובות הנכונות
    const ANSWERS = {
        q1: "dosh", // שאלה 1 - תשובה יחידה (radio button)
        q2: new Set(["zeev", "shmuel", "peretz"]) // שאלה 2 - תשובות מרובות (checkboxes)
        // Set = מבנה נתונים שמכיל ערכים ייחודיים, נוח לבדיקת השתייכות
    };

    // Q1 - שאלת בחירה רגילה (radio buttons)
    // IIFE (Immediately Invoked Function Expression) - פונקציה שמופעלת מיד
    // שימושי ליצירת scope מבודד - משתנים בפנים לא מזהמים את החוץ
    (function () {
        // מציאת האזור של שאלה 1
        const article = document.getElementById("q1-title")?.closest("article");
        if (!article) return; // אם לא נמצא - יציאה

        // מציאת התשובה שנבחרה
        // :checked = CSS selector שמוצא input מסומן
        const chosen = form.querySelector('input[name="q1"]:checked');
        const val = chosen ? chosen.value : ""; // ערך התשובה
        const ok = val === ANSWERS.q1; // בדיקת נכונות

        // הודעות משוב
        const msgOk = "✓ נכון. דוש הוא יוצר דמותו של ״שרוליק״.";
        const msgErr = "✗ לא מדויק. התשובה הנכונה היא: קריאל גרדוש (דוש).";
        setQuizFeedback(article, ok, ok ? msgOk : msgErr);

        // הוספת האינטראקציה למערך
        interactions.push({
            id: "Q1_shrulik_creator", // מזהה ייחודי
            type: "choice", // סוג השאלה
            student_response: getChosenInputLabelText(article, 'input[name="q1"]:checked'), // תשובת הסטודנט
            result: ok ? "correct" : "wrong", // תוצאה
            correct_responses: ["קריאל גרדוש (דוש)"] // התשובה הנכונה
        });
    })();

    // Q2 - שאלת בחירה מרובה (checkboxes)
    (function () {
        const article = document.getElementById("q2-title")?.closest("article");
        if (!article) return;

        // מציאת כל התשובות שנבחרו
        // Array.from ממיר NodeList למערך רגיל
        // map מעבירה כל אלמנט לפונקציה ומחזירה מערך חדש עם התוצאות
        const checked = Array.from(form.querySelectorAll('input[name="q2"]:checked')).map(i => i.value);
        const chosenSet = new Set(checked); // המרה ל-Set לבדיקה קלה

        // בדיקת נכונות - הגודל זהה וכל התשובות הנכונות נבחרו
        const sameSize = chosenSet.size === ANSWERS.q2.size;
        // every בודק שכל האלמנטים עומדים בתנאי
        const allIncluded = [...ANSWERS.q2].every(v => chosenSet.has(v));
        const ok = sameSize && allIncluded;

        const msgOk = "✓ נכון. הבחירה תואמת את קבוצת התשובות הנכונות.";
        const msgErr = "✗ לא מדויק. התשובות הנכונות הן: יעקב פרקש (זאב), שמואל כץ, פרץ ויינריך.";
        setQuizFeedback(article, ok, ok ? msgOk : msgErr);

        // מציאת הטקסט של כל התשובות שנבחרו
        const q2Response = getChosenCheckboxLabelsText(article, 'input[name="q2"]:checked');
        interactions.push({
            id: "Q2_holocaust_survivors",
            type: "choice-multiple",
            student_response: q2Response,
            result: ok ? "correct" : "wrong",
            correct_responses: ["יעקב פרקש (זאב), שמואל כץ, פרץ ויינריך"]
        });
    })();

    // Q3 - שאלה פתוחה (textarea)
    (function () {
        const article = document.getElementById("q3-title")?.closest("article");
        if (!article) return;

        // קריאת הטקסט שהוזן
        const raw = (form.q3?.value || "").trim();
        // שאלה פתוחה לא נבדקת אוטומטית - משוב ניטרלי
        setQuizFeedback(article, true, "✓ תודה. התשובה נקלטה (ללא בדיקה אוטומטית).", true);

        // הגבלת אורך התשובה ל-200 תווים (מניעת הצפה של ה-LMS)
        // slice חותך חרוזת מאינדקס 0 עד 200
        const limitedResponse = raw.slice(0, 200);

        interactions.push({
            id: "Q3_open_reflection",
            type: "fill-in",
            student_response: limitedResponse,
            result: "neutral", // לא נכון ולא שגוי - ניטרלי
            correct_responses: ["תשובה חופשית"]
        });
    })();

    return interactions; // החזרת מערך כל האינטראקציות
}

// פונקציה להצגת משוב על שאלה
// article = האזור של השאלה, isCorrect = נכון/לא נכון, message = ההודעה להצגה
function setQuizFeedback(article, isCorrect, message, neutral = false) {
    // ניקוי קלאסים קודמים
    article.classList.remove("is-correct", "is-incorrect");

    // הסרת משוב קודם אם קיים
    const prev = article.querySelector(".q-feedback");
    if (prev) prev.remove();

    // יצירת wrapper למשוב
    const wrap = document.createElement("div");
    wrap.className = "q-feedback";
    wrap.setAttribute("role", "status"); // נגישות
    wrap.setAttribute("aria-live", "polite"); // נגישות - הכרזה מנומסת

    // יצירת ה-alert עם הסגנון המתאים
    const alert = document.createElement("div");
    // בחירת קלאס Bootstrap לפי סוג המשוב
    const cls = neutral ? "alert-info" : (isCorrect ? "alert-success" : "alert-danger");
    alert.className = `alert ${cls} mb-0`; // mb-0 = margin bottom 0
    alert.innerHTML = message; // הצבת ההודעה

    wrap.appendChild(alert);
    article.appendChild(wrap);

    // הוספת קלאס לאזור השאלה (למעט במצב ניטרלי)
    if (!neutral) {
        article.classList.add(isCorrect ? "is-correct" : "is-incorrect");
    }
}

// פונקציה לניקוי כל המשוב מהחידון
// עוברת על כל השאלות ומנקה את הודעות המשוב
function clearAllQuizFeedback(form) {
    // querySelectorAll מוצא את כל השאלות (articles)
    form.querySelectorAll("article").forEach(article => {
        article.classList.remove("is-correct", "is-incorrect");
        const fb = article.querySelector(".q-feedback");
        if (fb) fb.remove();
    });
}

// פונקציה למציאת טקסט ה-label של input שנבחר
// scopeEl = האזור לחפש בו, selector = איזה input למצוא
function getChosenInputLabelText(scopeEl, selector) {
    const input = scopeEl.querySelector(selector);
    if (!input) return ""; // אם לא נמצא - מחרוזת ריקה
    // מציאת ה-label שמקושר ל-input
    const label = scopeEl.querySelector(`label[for="${input.id}"]`);
    return label ? label.textContent.trim() : "";
}

// פונקציה למציאת טקסט כל ה-labels של checkboxes שנבחרו
// מחזירה רשימה מופרדת בפסיקים
function getChosenCheckboxLabelsText(scopeEl, selector) {
    const inputs = Array.from(scopeEl.querySelectorAll(selector));
    // map עובר על כל input ומחזיר את טקסט ה-label שלו
    return inputs.map(input => {
        const label = scopeEl.querySelector(`label[for="${input.id}"]`);
        return label ? label.textContent.trim() : "";
    }).join(', '); // join מחבר את המערך לחרוזת אחת עם פסיק ביניהם
}

/* =========================================
   Page Initialization
   ========================================= */

// פונקציה לאתחול הדף
// מפעילה את כל הפונקציות שצריכות לרוץ בעת טעינת הדף
function initPage() {
    buildPioneersCards(); // בניית כרטיסי החלוצים
    bindSearchEvents(); // קישור אירועי חיפוש
    bindModalEvents(); // קישור אירועי Modal
    bindQuizEvents(); // קישור אירועי חידון
}

// בדיקה אם המסמך עדיין נטען או שכבר נטען
if (document.readyState === 'loading') {
    // אם עדיין נטען - חכה ל-DOMContentLoaded
    document.addEventListener("DOMContentLoaded", initPage);
} else {
    // אם כבר נטען - הפעל מיד
    // זה מטפל במקרה שהסקריפט נטען אחרי שה-DOM כבר מוכן
    initPage();
}