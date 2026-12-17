// Seller portal language layer (15.12.2026, Baruch: «מאשר, באנגלית»).
// Hebrew is the default and nothing here runs for it: no text is touched and the page stays RTL.
// English is chosen by ?lang=en (the link in the owner's English email), by the small language
// button, or by the server (businesses.owner_language) after login. In English the page turns LTR
// and every Hebrew text node / label is replaced from the dictionary below. Content written by
// BSD staff (notes, statuses, business details) arrives already translated by the server.
(()=>{'use strict';
const KEY='bsd-portal-lang',AUTO='bsd-portal-lang-auto';
const store={get:k=>{try{return localStorage.getItem(k)||'';}catch{return '';}},set:(k,v)=>{try{v?localStorage.setItem(k,v):localStorage.removeItem(k);}catch{}}};
const valid=v=>v==='he'||v==='en'?v:'';
// 1) ?lang=xx in the address wins and is remembered as the owner's own choice.
const q=new URLSearchParams(location.search).get('lang');
if(valid(q)){store.set(KEY,q);try{const u=new URL(location.href);u.searchParams.delete('lang');history.replaceState(null,'',u.pathname+u.search+u.hash);}catch{}}
const staffPreview=location.hash.startsWith('#preview=');
let locked=!staffPreview&&q==='en';
let lang=staffPreview?'he':valid(q)||valid(store.get(KEY))||valid(store.get(AUTO))||'he';
const EN={
// login page
'BSD | האזור האישי של בעלי העסקים':'BSD | Business owners\' personal area','מחברים עסקים להזדמנויות':'Connecting businesses with opportunities','ליווי אישי. דיסקרטיות. שקיפות.':'Personal support. Discretion. Transparency.',
'יציאה מהאזור האישי':'Sign out','BSD אתר הבית':'BSD home page','הלוגו הרשמי של BSD':'The official BSD logo','עסקים גדולים':'Great businesses','מתחילים באנשים נכונים':'start with the right people',
'ליווי מקצועי. חיבורים מדויקים. דרך משותפת.':'Professional support. Precise connections. A shared path.','יתרונות BSD':'BSD advantages','תמונה ברורה של הדרך':'A clear picture of the way','מסמכים ועדכונים במקום אחד':'Documents and updates in one place',
'חיבורים לאנשים הנכונים':'Connections to the right people','ליווי אישי וזמינות של צוות BSD':'Personal support from an available BSD team','שיווק עם מיקוד':'Focused marketing','דוחות פרסום ועדכוני פעילות':'Advertising reports and activity updates',
'דיסקרטיות לאורך התהליך':'Discretion throughout the process','המידע העסקי שלך בידיים מקצועיות':'Your business information is in professional hands','יחד':'Together','לפרק הבא של העסק שלך':'towards the next chapter of your business',
'ברוכים הבאים':'Welcome','לאזור האישי של בעלי העסקים':'to the business owners\' personal area','כאן תוכלו לצפות בעדכונים, במסמכים ובדוחות הפרסום של העסק שלכם.':'Here you can see the updates, documents and advertising reports of your business.',
'הכול במקום אחד, בצורה נוחה ובטוחה.':'All in one place, easily and securely.','שם משתמש':'Username','סיסמה':'Password','הצגת סיסמה':'Show password','הסתרת סיסמה':'Hide password','כניסה לאזור האישי':'Sign in to your personal area',
'שכחתי שם משתמש':'Forgot username','שכחתי סיסמה':'Forgot password','זקוקים לעזרה?':'Need help?','צוות BSD כאן בשבילכם':'The BSD team is here for you',
'כי כל עסק':'Because every business','מספר סיפור.':'tells a story.','אנחנו כאן':'We are here','כדי לכתוב איתכם':'to write with you','את הפרק הבא.':'the next chapter.',
'מיקוד בתוצאה':'Focused on results','חיבורים עסקיים':'Business connections','דיסקרטיות מלאה':'Complete discretion','ליווי אישי ומקצועי':'Personal, professional support',
'העסק שלך. המחויבות שלנו.':'Your business. Our commitment.','יצירת קשר עם BSD':'Contact BSD','עסקים עושים':'Business is done','עם אנשים':'with people','© BSD Business Brokers Israel · כל הזכויות שמורות':'© BSD Business Brokers Israel · All rights reserved',
// dashboard frame
'האזור האישי שלך':'Your personal area','תפריט האזור האישי':'Personal area menu','דף הבית':'Home','הפעילות למען העסק':'Activity for your business','פניות יזומות':'Proactive outreach','המסמכים שלי':'My documents',
'דוחות פעילות שיווקית':'Marketing activity reports','פרטי העסק':'Business details','צריכים אותנו? אנחנו כאן.':'Need us? We are here.','ליווי אישי בכל שלב':'Personal support at every stage','שליחת הודעה':'Send a message','החלפת סיסמה':'Change password',
'צפייה כבעל העסק — מסך בדיקה של ההנהלה. כניסה זו לא נספרת, וגם לא צפיות או הורדות קבצים.':'Viewing as the owner (management check). This visit, views and downloads are not counted.',
'ליווי מקצועי למכירת העסק':'Professional support for selling your business','רענון מידע':'Refresh',
'ממשיכים לפעול למען הצלחת מכירת העסק שלך':'We keep working to successfully sell your business',
'צוות BSD ממשיך להשקיע מאמצים רבים בקידום העסק שלך ובאיתור הרוכשים המתאימים ביותר, באמצעות שילוב של פעילות שיווקית רחבה, פניות יזומות ואישיות למאגר הרוכשים שלנו ולחברי מועדון VIP.':'The BSD team continues to invest a great deal of effort in promoting your business and finding the most suitable buyers, through a combination of broad marketing activity and proactive, personal outreach to our buyer database and to our VIP club members.',
'העסק שלך משולב בתוכנית שיווק מתמשכת במגוון ערוצי הפרסום והמדיה. במסגרת זו אנו מרעננים את תכני הפרסום, משנים תמונות ומסרים שיווקיים, מגוונים את קבוצות הפרסום ופועלים ליצירת הזדמנויות חדשות וחשיפה לקהלים נוספים.':'Your business is part of an ongoing marketing plan across a range of advertising and media channels. As part of it we refresh the advertising content, change images and marketing messages, vary the advertising groups and work to create new opportunities and exposure to new audiences.',
'אנו מאמינים כי התמדה, פעילות עקבית והתאמה מתמדת של אסטרטגיית השיווק הן חלק משמעותי בתהליך מכירת עסק.':'We believe that persistence, consistent activity and continuous adjustment of the marketing strategy are an important part of selling a business.',
'אנו מעריכים את האמון והסבלנות שלך וממשיכים לפעול בנחישות, במקצועיות ובמחויבות מלאה לקידום מכירת העסק.':'We appreciate your trust and patience, and we keep working with determination, professionalism and full commitment to sell your business.',
'אנחנו כאן בשבילך וממשיכים לעבוד עבורך.':'We are here for you and we keep working for you.','מנגנוני הפרסום שלנו במדיות החברתיות':'How we advertise on social media',
'אנחנו פועלים בסבבי פרסום מדורגים ומתמשכים תוך התחשבות בכללי הפלטפורמות. בדרך כלל אנו מפרסמים בשלוש עד ארבע קבוצות ביום, ממשיכים בסבבים נוספים בימים הבאים, מגוונים את הקבוצות ומרעננים את התמונות והמסרים השיווקיים.':'We advertise in gradual, ongoing rounds that respect the platforms\' rules. We usually post in three to four groups a day, continue with more rounds over the following days, vary the groups and refresh the images and marketing messages.',
'השיווק שלנו הוא תהליך מתמשך ולא פעולה חד פעמית.':'Our marketing is an ongoing process, not a one-time action.',
'תמונת מצב':'Overview','שלום,':'Hello,','כאן תראו בכל רגע עם מי שוחחנו על העסק שלכם, מה יצא מכל שיחה ומה הצעד הבא. הנתונים נלקחים ישירות מהמערכת של BSD.':'Here you can see at any time who we spoke with about your business, what came out of each conversation and what the next step is. The data comes directly from the BSD system.',
'מה עשינו לאחרונה לקידום מכירת העסק שלך?':'What have we done lately to sell your business?','ברוכים הבאים לפורטל הבעלים של BSD מכירת עסקים.':'Welcome to the BSD owners\' portal.',
'אנחנו מאמינים בשקיפות מלאה מולכם. כל פעולה שאנחנו עושים למען מכירת העסק שלכם, כמו פרסום, פניות, שיחות עם קונים, פגישות וניסיונות שכנוע, מתועדת ומוצגת לכם כאן.':'We believe in full transparency with you. Every action we take to sell your business, such as advertising, outreach, calls with buyers, meetings and persuasion efforts, is recorded and shown to you here.',
'הדיסקרטיות שלכם חשובה לנו: העסק מוצג לקונים באופן אנונימי, ופרטים מזהים נמסרים רק לקונים רציניים ובתיאום איתכם.':'Your discretion matters to us: the business is presented to buyers anonymously, and identifying details are shared only with serious buyers and in coordination with you.',
'אנחנו עובדים בשבילכם כל יום, והמטרה שלנו אחת: למכור את העסק שלכם במחיר הטוב ביותר.':'We work for you every day, and we have one goal: to sell your business at the best price.',
'לכל שאלה: ברוך איזון,':'For any question: Baruch Ezon,','הפעילות שלנו למען העסק שלך':'Our activity for your business','לכל הפעילות':'All activity',
'כאן תראו כל פנייה, שיחה ופגישה שקיימנו עם קונים פוטנציאליים לעסק שלכם, כולל מה הוצע ומה נענה. שמות הקונים מוצגים רק לכם, באזור האישי של העסק שלכם.':'Here you can see every approach, call and meeting we had with potential buyers for your business, including what was offered and how they responded. Buyer names are shown only to you, in your business\'s personal area.',
'צועדים איתך קדימה':'Moving forward with you','השותפות שלנו, ההזדמנות שלך':'Our partnership, your opportunity',
'תודה על האמון ועל שיתוף הפעולה לאורך הדרך. מכירת עסק היא צעד משמעותי, ואנו יודעים שמאחוריו עומדים שנים של עשייה והשקעה אישית. התהליך דורש סבלנות, דיוק ובחינה מקצועית של כל הזדמנות, ואנחנו בבי אס די איתך בכל שלב.':'Thank you for your trust and cooperation along the way. Selling a business is a big step, and we know it stands on years of work and personal investment. The process takes patience, precision and a professional look at every opportunity, and we at BSD are with you at every stage.',
'האזור האישי שלך נועד לשמור אותך מעודכן בהתקדמות המכירה ולתת לך תמונה ברורה של הפעילות לקידומה. יחד, בשקיפות ובתשומת לב לפרטים, נפעל למצוא את הקונה המתאים ולהוביל עסקה נכונה עבורך.':'Your personal area keeps you updated on the progress of the sale and gives you a clear picture of the work behind it. Together, with transparency and attention to detail, we will find the right buyer and lead the right deal for you.',
'הערוצים השיווקיים שלנו':'Our marketing channels','עקבו אחרינו ותראו איך אנחנו משווקים':'Follow us and see how we market','«הזירה» – מכירה וקניית עסקים בפייסבוק':'«HaZira»: buying and selling businesses on Facebook',
'קבוצה בבעלותנו, שבה מתפרסמים חלק מהעסקים שאנחנו משווקים.':'Our own group, where some of the businesses we market are published.','לקבוצה':'To the group','BSD – Business Brokers Israel בפייסבוק':'BSD – Business Brokers Israel on Facebook',
'הקבוצה של BSD לתיווך עסקים ונדל"ן.':'The BSD group for business and real estate brokerage.','ברוך איזון – BSD באינסטגרם':'Baruch Ezon – BSD on Instagram','עדכונים, סרטונים ועסקים חדשים למכירה.':'Updates, videos and new businesses for sale.','לעמוד':'To the page',
'קונים שקיבלו את העסק':'Buyers who received the business','לטבלת הקונים':'To the buyers list','לפירוט הפניות':'To the outreach details','מסמכים זמינים':'Available documents','לצפייה במסמכים':'View documents','קבצים נוספים':'Additional files','לצפייה בקבצים':'View files','לצפייה בדוחות':'View reports',
'עדכון אחרון מצוות BSD':'Latest update from the BSD team','עדכונים אישיים יופיעו כאן':'Personal updates will appear here','עדכון מצוות BSD':'Update from the BSD team','ניתן לפנות לצוות BSD לקבלת מידע על תהליך מכירת העסק.':'You can contact the BSD team for information about the sale process.',
'שקיפות מלאה בתהליך':'Full transparency in the process','איפה העסק מופץ':'Where your business is marketed','הצג הכל':'Show all',
'קונים פוטנציאליים לעסק':'Potential buyers for your business','בכל כרטיס מופיעים פרטי ההתאמה. כשיש תיעוד שיחות, אפשר לפתוח אותו בלחיצה על «פירוט מלא».':'Each card shows the details of the match. When calls were recorded, you can open them with «Full details».',
'חתום':'Signed','הקונה חתם על הסכם סודיות ותיווך, ורק אז מקבל חומרים מלאים.':'The buyer signed a confidentiality and brokerage agreement, and only then receives full materials.','נשלח הסכם':'Agreement sent','ההסכם נשלח וממתין לחתימה.':'The agreement was sent and is awaiting signature.','לא נשלח':'Not sent','טרם נשלח לקונה הסכם לחתימה.':'No agreement has been sent to the buyer yet.',
'אנשי קשר שצוות BSD פנה אליהם עבור העסק, גם אם הם עדיין לא רשומים כקונים. מוצגים כאן השם, הערוץ, הסיבה, השלב והצעד הבא. טלפון ודוא״ל לא מוצגים כאן.':'Contacts the BSD team approached for your business, even if they are not registered as buyers yet. Shown here: the name, channel, reason, stage and next step. Phone numbers and emails are not shown.',
'המסמכים שצוות BSD הכין עבור העסק שלך מתעדכנים כאן אוטומטית (הגרסה האחרונה של כל מסמך)':'The documents the BSD team prepared for your business are updated here automatically (the latest version of each document)','קבצים, תמונות ומסמכים נוספים שצוות BSD שיתף איתך':'More files, images and documents the BSD team shared with you',
'לעדכון פרטים, ניתן לשלוח הודעה לצוות BSD.':'To update details, you can send a message to the BSD team.','סגור ✕':'Close ✕','סגירה':'Close',
// rendered by portal.js
'שם המשתמש או הסיסמה אינם תקינים':'The username or password is incorrect','בוצעו ניסיונות רבים. אפשר לנסות שוב בעוד 15 דקות':'Too many attempts. You can try again in 15 minutes','הכניסה פגה. יש להתחבר מחדש':'Your session has expired. Please sign in again',
'יש לבחור סיסמה עם לפחות 10 תווים, אותיות ומספרים':'Please choose a password with at least 10 characters, letters and numbers','הסיסמה הנוכחית אינה נכונה':'The current password is incorrect','קישור ההפעלה אינו תקף, כבר נוצל או שפג תוקפו. אפשר לפנות לצוות BSD':'The activation link is not valid, was already used or has expired. Please contact the BSD team',
'הקובץ אינו זמין כרגע':'The file is not available right now','השירות אינו זמין כרגע. אפשר לנסות שוב בהמשך':'The service is not available right now. Please try again later','במצב צפייה כבעל העסק לא ניתן לשנות סיסמה או לשלוח הודעה':'In owner view you cannot change the password or send a message',
'סביבת הבדיקה טרם חוברה לשירות המאובטח':'The test environment is not connected to the secure service yet','יש לבחור סיסמה אישית לפני צפייה במידע':'Please choose a personal password before viewing the information','לא ניתן להשלים את הפעולה כרגע':'The action cannot be completed right now',
'הכניסה הסתיימה לאחר 30 דקות ללא פעילות':'You were signed out after 30 minutes without activity','בחירת סיסמה אישית':'Choose a personal password','לשמירה על המידע העסקי שלך, יש לבחור סיסמה אישית.':'To protect your business information, please choose a personal password.',
'אפשר להחליף את הסיסמה שקיבלת מ-BSD בסיסמה אישית שרק את/ה מכיר/ה.':'You can replace the password you received from BSD with a personal password that only you know.','הסיסמה הנוכחית':'Current password','סיסמה חדשה':'New password','אימות הסיסמה החדשה':'Confirm the new password','אימות הסיסמה':'Confirm the password',
'לפחות 10 תווים הכוללים אותיות ומספרים':'At least 10 characters including letters and numbers','שמירת הסיסמה':'Save the password','הסיסמאות החדשות אינן זהות':'The new passwords do not match','הסיסמאות אינן זהות':'The passwords do not match','הסיסמה עודכנה. מהכניסה הבאה יש להשתמש בסיסמה החדשה.':'Your password was updated. Please use the new password from your next sign-in.',
'המסמכים שצוות BSD מכין עבור העסק (תקציר, הערכת שווי, חקר שוק) יופיעו כאן אוטומטית.':'The documents the BSD team prepares for your business (summary, valuation, market research) will appear here automatically.','דוחות פעילות שיעודכנו על ידי צוות BSD יופיעו כאן. למידע על פעילות השיווק, ניתן לפנות אלינו.':'Activity reports added by the BSD team will appear here. For information about the marketing activity, you can contact us.',
'קבצים נוספים שצוות BSD ישתף איתך יופיעו כאן.':'More files the BSD team shares with you will appear here.','צפייה':'View','הורדת PDF':'Download PDF','הורדה':'Download',
'נמצאה התאמה':'Match found','מידע ראשוני':'Initial information','הסכם חתום':'Signed agreement','חומרים מלאים':'Full materials','משא ומתן':'Negotiation','התהליך הסתיים':'The process has ended',
'צוות BSD':'BSD team','התנהלה שיחה עם הלקוח, קיבל פרטים ראשונים. ממתינים לתגובות, ניצור איתו קשר בעוד כמה ימים.':'We spoke with the buyer and shared initial details. We are waiting for their response and will follow up in a few days.',
'כשצוות BSD יפנה לאנשי קשר עבור העסק, הפניות יופיעו כאן. בלי טלפון ובלי דוא״ל.':'When the BSD team approaches contacts for your business, the outreach will appear here, without phone numbers or emails.','כל פנייה, שיחה ופגישה עם קונה פוטנציאלי תתועד ותופיע כאן.':'Every approach, call and meeting with a potential buyer will be recorded and shown here.',
'קונה פוטנציאלי':'Potential buyer','מה עשינו:':'What we did:','תגובת הקונה:':'Buyer\'s response:','טרם עודכן':'Not updated yet','מהות השיחה':'Topic of the call','מה מסרנו':'What we shared','תגובת הקונה':'Buyer\'s response','מעקב':'Follow-up',
'קונים פוטנציאליים לעסק שלך יופיעו כאן בכרטיס אישי.':'Potential buyers for your business will appear here, each on a personal card.','שיחה / עדכון אחרון':'Latest call / update','סטטוס הסכם':'Agreement status','תקציר אנונימי':'Anonymous summary','נשלח':'Sent','אין תיעוד שליחה':'No record of sending',
'חומרים שנמסרו':'Materials shared','המשך טיפול':'Next steps','הטיפול הסתיים':'Handling has ended','טרם עודכן תיעוד שיחות לקונה זה.':'No calls have been recorded for this buyer yet.','פירוט מלא':'Full details',
'קונים שהיה איתם קשר':'Buyers we were in touch with','בתהליך פעיל':'In an active process','חתמו על הסכם':'Signed an agreement','קיבלו חומרים מלאים':'Received full materials','במשא ומתן':'In negotiation',
'שיחה':'Call','שליחת מידע':'Information sent','חתימה':'Signature','פנייה יזומה':'Proactive outreach','דוח שיווק':'Marketing report','עדכון':'Update','פגישה':'Meeting',
'טרם עודכנו פעולות לעסק זה. כל שיחה, שליחת מידע, חתימה ודוח חדש יופיעו כאן לפי התאריך.':'No actions have been recorded for this business yet. Every call, information sent, signature and new report will appear here by date.',
'כל קונה שצוות BSD שוחח איתו על העסק, פעם אחת לכל קונה':'Every buyer the BSD team spoke with about your business, counted once','קונים שחתמו':'Buyers who signed','חתמו על הסכם סודיות ותיווך':'Signed a confidentiality and brokerage agreement','קונים בתהליך פעיל':'Buyers in an active process','קונים שהטיפול בהם עדיין נמשך':'Buyers we are still working with',
'אנשי קשר שפנינו אליהם ביוזמתנו':'Contacts we approached on our own initiative','דוחות שיווק זמינים':'Available marketing reports','דוחות פעילות שיווקית לצפייה':'Marketing activity reports to view',
'נתוני האתר אינם זמינים כרגע.':'Website data is not available right now.','לא זמין':'Not available','כניסות לאתר BSD':'Visits to the BSD website','צפיות ברשימת עסקים למכירה':'Views of the businesses-for-sale list','צפיות מתועדות בעמוד העסק':'Recorded views of your business page','פעילות באתר בשבוע האחרון':'Website activity in the last week',
'פורסם':'Published','ממתין לאישור':'Awaiting approval','פייסבוק':'Facebook','פרסומי מדיה':'Media posts','הנתונים אינם זמינים כרגע.':'The data is not available right now.','לא תועד':'Not recorded','רישומי פרסום':'Recorded posts','חברי קבוצות (קהל פוטנציאלי)':'Group members (potential audience)','פורסמו':'Published','ממתינים לאישור':'Awaiting approval','חשיפות שנמדדו':'Measured impressions',
'פעילות במדיות החברתיות':'Social media activity','מדד':'Measure','השבוע':'This week','עד כה':'So far','חברי קבוצות אינם חשיפות בפועל; ייתכנו חפיפות. נתוני תגובות ואינסטגרם שלא תועדו אינם מוצגים כאפס.':'Group members are not actual impressions, and groups may overlap. Comments and Instagram data that were not recorded are not shown as zero.',
'פירוט כל הפרסומים המתועדים':'All recorded posts','תאריך':'Date','מדיה':'Media','קבוצה':'Group','חברים':'Members','סטטוס':'Status','חשיפות':'Impressions','הרשימה מוגבלת; הנתונים המצטברים אינם מלאים.':'The list is limited, so the cumulative figures are not complete.',
'הופץ ללקוחות VIP':'Sent to VIP clients','הופץ לכל סוכני BSD':'Sent to all BSD agents','הופץ במערכות המדיה של BSD':'Published in BSD media channels','החשיפה הראשונה מתבצעת מול קונים פוטנציאליים הרשומים במאגר הקונים של החברה.':'The first exposure is to potential buyers registered in the company\'s buyer database.',
'בכל ערוצי הפרסום החומרים מוצגים תמיד באופן אנונימי. המידע המלא והאמיתי על העסק נמסר אך ורק למי שחתם על הסכם שמירת סודיות מול החברה, ורק לאחר בחינה מעמיקה של יכולותיו ושל רצונו האמיתי לרכוש את העסק.':'In all advertising channels the materials are always shown anonymously. The full, real information about the business is given only to those who signed a confidentiality agreement with the company, and only after a careful check of their ability and genuine wish to buy the business.',
'ההפצה עדיין לא התחילה. ברגע שתתחיל, הערוצים יסומנו כאן.':'Marketing has not started yet. Once it starts, the channels will be marked here.','בוצע':'Done','ערוץ מופעל, ביצוע טרם אומת':'Channel on, not yet confirmed','טרם בוצע':'Not done yet',
'טרם עודכנו':'Not updated yet','אין עדיין':'None yet','שלום':'Hello','הפעילות אינה זמינה כרגע. אפשר לרענן בעוד כמה דקות או לפנות לצוות BSD.':'The activity is not available right now. You can refresh in a few minutes or contact the BSD team.',
'טבלת הקונים אינה זמינה כרגע. אפשר לרענן בעוד כמה דקות או לפנות לצוות BSD.':'The buyers list is not available right now. You can refresh in a few minutes or contact the BSD team.','רשימת הפניות אינה זמינה כרגע. אפשר לרענן בעוד כמה דקות או לפנות לצוות BSD.':'The outreach list is not available right now. You can refresh in a few minutes or contact the BSD team.',
'שם העסק':'Business name','איש קשר':'Contact','טלפון':'Phone','מיקום':'Location','טוען את הקובץ...':'Loading the file...','אם התצוגה אינה מופיעה במכשיר שלך, ניתן לפתוח את הקובץ בחלון נפרד או להוריד אותו.':'If the preview does not appear on your device, you can open the file in a separate window or download it.',
'פתיחה בחלון נפרד':'Open in a separate window','תצוגת מסמך PDF':'PDF document preview','שחזור שם משתמש':'Recover username','איפוס סיסמה':'Reset password','הבקשה תועבר לצוות BSD. פרטי חשבונות אינם נחשפים בטופס זה.':'Your request will go to the BSD team. Account details are never shown in this form.',
'שם המבקש':'Your name','הערה אופציונלית':'Optional note','שליחת בקשה':'Send request','הבקשה התקבלה ותועבר לצוות BSD':'Your request was received and will go to the BSD team','שליחת הודעה לצוות BSD':'Send a message to the BSD team','הפנייה תישלח עם שם העסק ופרטי החשבון שלך.':'Your message will be sent with your business name and account details.',
'ההודעה שלך':'Your message','ההודעה התקבלה במערכת BSD':'Your message was received by BSD','הפעלת האזור האישי':'Activate your personal area','ברוכים הבאים לאזור האישי של BSD. כדי להפעיל את החשבון, יש לבחור סיסמה אישית.':'Welcome to your personal BSD area. To activate the account, please choose a personal password.',
'לפחות 10 תווים הכוללים אותיות ומספרים. הקישור פועל פעם אחת בלבד.':'At least 10 characters including letters and numbers. The link works only once.','הפעלת החשבון':'Activate the account','יצאת מהאזור האישי':'You have signed out',
// labels the server keeps in Hebrew (keys named "type") + file kinds
'תקציר אנונימי מורחב':'Extended anonymous summary','פרופיל עסק':'Business profile','תקציר מלא':'Full summary','הערכת שווי':'Valuation','חקר שוק':'Market research','דוחות כספיים':'Financial statements','חוזים ומסמכים':'Contracts and documents','תמונות העסק':'Business photos','מסמך':'Document','קובץ נוסף':'Additional file','קובץ שהוסר':'Removed file','יש הסכם חתום':'A signed agreement is in place',
};
const DICT={en:EN};
// Templates with a variable part. Each returns the English text or null.
const PATTERNS=[
 [/^שלום, (.+)$/,m=>`Hello, ${m[1]}`],[/^שלום (.+),$/,m=>`Hello ${m[1]},`],
 [/^לכל (\d+) הפעולות$/,m=>`All ${m[1]} actions`],[/^להצגת כל (\d+) הפעולות$/,m=>`Show all ${m[1]} actions`],
 [/^פירוט מלא · עוד (\d+) שיחות$/,m=>`Full details · ${m[1]} more calls`],[/^\(מחפש ([\s\S]+)\)$/,m=>`(looking for ${m[1]})`],
 [/^מקור הפנייה: ([\s\S]+)$/,m=>`Source: ${m[1]}`],[/^הצעד הבא: ([\s\S]*)$/,m=>`Next step: ${m[1]}`],[/^תקופה: ([\s\S]+)$/,m=>`Period: ${m[1]}`],
 [/^\(הותקן קובץ חדש ([\s\S]+)\)$/,m=>`(new file added ${m[1]})`],[/^שלב (\d+) מתוך (\d+)$/,m=>`Step ${m[1]} of ${m[2]}`],[/^מעקב ב-([\s\S]+)$/,m=>`Follow-up on ${m[1]}`],
 [/^השבוע האחרון: ([\s\S]*) עד ([\s\S]*) \(לא כולל יום הסיום\)$/,m=>`Last week: ${m[1]} to ${m[2]} (end date not included)`],
 [/^החשבון הופעל\. שם המשתמש שלך לכניסות הבאות: ([\s\S]+)$/,m=>`Your account is active. Your username for future sign-ins: ${m[1]}`],
 [/^([\s\S]+) — צפייה בדוח$/,m=>`${tr(m[1])} — view the report`],
];
// Short Hebrew fragments that can sit inside a longer, already translated line.
const FRAGMENTS=[['(צוות BSD)','(BSD team)']];
const HEB=/[֐-׿]/;
function tr(src){
 if(lang==='he')return src;
 const d=DICT[lang]||{};
 const lead=src.match(/^\s*/)[0],tail=src.match(/\s*$/)[0];let t=src.trim();if(!t||!HEB.test(t))return src;
 let arrow='';if(/\s*←$/.test(t)){t=t.replace(/\s*←$/,'');arrow=' →';}
 let out=d[t];
 if(out==null)for(const [re,fn] of PATTERNS){const m=re.exec(t);if(m){out=fn(m);break;}}
 if(out==null&&t.includes(' · ')){const parts=t.split(' · ');if(parts.some(p=>d[p.trim()]!=null))out=parts.map(p=>d[p.trim()]??p).join(' · ');}
 if(out==null){let r=t;for(const [h,e] of FRAGMENTS)r=r.split(h).join(e);const fb=d['התנהלה שיחה עם הלקוח, קיבל פרטים ראשונים. ממתינים לתגובות, ניצור איתו קשר בעוד כמה ימים.'];r=r.split('התנהלה שיחה עם הלקוח, קיבל פרטים ראשונים. ממתינים לתגובות, ניצור איתו קשר בעוד כמה ימים.').join(fb);if(r!==t)out=r;}
 if(lang==='en'&&(out==null||HEB.test(out)))return lead+'Translation pending'+tail;
 if(out==null)return src;
 return lead+out+arrow+tail;
}
const ATTRS=['placeholder','aria-label','title','alt'];
function walk(root){
 if(lang==='he'||!root)return;
 if(root.nodeType===3){const v=tr(root.nodeValue);if(v!==root.nodeValue)root.nodeValue=v;return;}
 if(root.nodeType!==1&&root.nodeType!==9&&root.nodeType!==11)return;
 if(root.nodeType===1){if(root.tagName==='SCRIPT'||root.tagName==='STYLE'||root.tagName==='TEXTAREA'||root.isContentEditable)return;for(const a of ATTRS)if(root.hasAttribute&&root.hasAttribute(a)){const v=root.getAttribute(a),n=tr(v);if(n!==v)root.setAttribute(a,n);}}
 const tw=document.createTreeWalker(root,NodeFilter.SHOW_TEXT|NodeFilter.SHOW_ELEMENT);let n=tw.nextNode();
 while(n){if(n.nodeType===3){if(HEB.test(n.nodeValue)){const p=n.parentNode;if(!(p&&(p.tagName==='SCRIPT'||p.tagName==='STYLE'||p.tagName==='TEXTAREA'))){const v=tr(n.nodeValue);if(v!==n.nodeValue)n.nodeValue=v;}}}else{for(const a of ATTRS)if(n.hasAttribute(a)){const v=n.getAttribute(a),x=tr(v);if(x!==v)n.setAttribute(a,x);}}n=tw.nextNode();}
}
let observer=null;
function apply(){
 const html=document.documentElement;
 if(lang==='he'){
  if(html.dataset.portalLang&&html.dataset.portalLang!=='he'){location.reload();return;} // back to Hebrew: reload the original page
  html.dataset.portalLang='he';drawSwitch();return;}
 html.lang=lang;html.dir='ltr';html.dataset.portalLang=lang;document.title=tr(document.title);
 if(lang==='en')document.querySelectorAll('img[src="logo.png"]').forEach(el=>{el.alt='BSD Business Brokers Israel'});
 walk(document.body);
 if(!observer){observer=new MutationObserver(list=>{for(const m of list){if(m.type==='characterData')walk(m.target);else if(m.type==='attributes')walk(m.target);else m.addedNodes.forEach(walk);}});observer.observe(document.body,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:ATTRS});}
 drawSwitch();
}
// Small language button in the top bar: «English» on the Hebrew page, «עברית» on the English page.
function drawSwitch(){
 if(locked||staffPreview){document.getElementById('langSwitch')?.remove();return}
 const top=document.querySelector('header.top');if(!top)return;
 let b=document.getElementById('langSwitch');
 // Shown only to an owner who works in English (or chose a language). Hebrew owners see the page exactly as before.
 if(lang==='he'&&!valid(store.get(KEY))&&store.get(AUTO)!=='en'){if(b)b.remove();return;}
 if(!b){b=document.createElement('button');b.id='langSwitch';b.type='button';b.className='lang-switch';top.insertBefore(b,document.getElementById('logout'));b.addEventListener('click',()=>{const next=lang==='he'?'en':'he';store.set(KEY,next);if(next==='he'){location.reload();return;}lang=next;apply();if(typeof window.BSDPortalReload==='function')window.BSDPortalReload();});}
 const label=lang==='he'?'English':'עברית';
 if(b.textContent!==label){b.textContent=label;}
 b.setAttribute('lang',lang==='he'?'en':'he');b.setAttribute('aria-label',lang==='he'?'Switch to English':'מעבר לעברית');b.title=b.getAttribute('aria-label');
}
window.BSDPortalLang={
 get lang(){return lang;},
 t:tr,
 // Sent with the dashboard request only when the owner chose a language themselves.
 request(){const own=valid(store.get(KEY));return own?{lang:own}:{};},
 // Server answer (businesses.owner_language or the owner's own choice). Remembered for the next visit.
 fromServer(serverLang,ownerLang,preview){
  const v=valid(serverLang);if(!v)return;
  locked=!preview&&ownerLang==='en';
  if(preview){lang='he';return}
  store.set(AUTO,v);if(locked)store.set(KEY,'');
  if(v!==lang){lang=v;apply()}else drawSwitch();
 },
 apply
};
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',apply);else apply();
})();
