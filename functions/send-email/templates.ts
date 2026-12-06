// PrimeSIM e-mail templates: responsive brand HTML + plain text.
// Templates: esim_ready, refund_processed, welcome, generic.
// Languages: en, tr, es, it, de, fr, ru, ar (RTL), ja, zh, sr (Latin), sq. Unknown language → en.
// Every value that comes from the database is HTML-escaped; links are limited to our own sites,
// the Apple eSIM universal link and mailto.
import { qrPng } from "./qr.ts";
import type { InlineImage } from "./smtp.ts";

export const LOCALES = ["en", "tr", "es", "it", "de", "fr", "ru", "ar", "ja", "zh", "sr", "sq"] as const;
export type Locale = typeof LOCALES[number];
export const TEMPLATES = ["esim_ready", "refund_processed", "welcome", "generic"] as const;
export type Template = typeof TEMPLATES[number];

export const SITE = "https://theprimesim.com";
export const SUPPORT_EMAIL = "support@primesimobile.com";
const COMPANY = "Prime Telekom & Teknoloji A.Ş.";
const LOGO = `${SITE}/logo.png`;
// web/app/globals.css
const C = { navy: "#262f5e", blue: "#22609a", sky: "#1fa8dc", ink: "#1b2140", muted: "#5d6585", line: "#e3e7f1", bg: "#f6f8fc", warnBg: "#fff6e0", warnInk: "#7a5200" };
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,'Noto Sans',sans-serif";
const MONO = "ui-monospace,SFMono-Regular,Menlo,Consolas,'Liberation Mono',monospace";
const IOS_LINK = "https://esimsetup.apple.com/esim_qrcode_provisioning?carddata=";
const LINK_HOSTS = ["theprimesim.com", "www.theprimesim.com", "admin.theprimesim.com", "primesimobile.com", "www.primesimobile.com"];

export function normLocale(l: unknown): Locale {
  const two = String(l ?? "").trim().toLowerCase().slice(0, 2);
  return (LOCALES as readonly string[]).includes(two) ? two as Locale : "en";
}

interface Strings {
  hi: string; hiName: string;                       // {name}
  help: string; helpCenter: string; why: string;
  // esim_ready
  esSubject: string;                                // {plan}
  esPre: string;                                    // {order}
  esTitle: string; esIntro: string;                 // {plan}
  order: string; plan: string;
  esOf: string;                                     // {n} {total}
  esIosBtn: string; esIosHint: string; esQrAlt: string; esQrHint: string;
  esManual: string; esSmdp: string; esCode: string;
  esTips: string; esTip1: string; esTip2: string; esTip3: string; esTip4: string;
  esGuides: string; esManage: string; esTest: string;
  // refund_processed
  rfSubject: string;                                // {order}
  rfTitle: string; rfWallet: string; rfCard: string; // {amount} {order}
  rfFull: string; amount: string; rfTo: string; rfToWallet: string; rfToCard: string;
  rfBtnWallet: string; rfBtnAccount: string;
  // welcome
  wSubject: string; wTitle: string; wIntro: string; w1: string; w2: string; w3: string; wBtn: string;
}

const T: Record<Locale, Strings> = {
  en: {
    hi: "Hello,", hiName: "Hello {name},",
    help: "Need help? Reply to this e-mail or visit our", helpCenter: "Help Center",
    why: "You are receiving this message because of activity on your PrimeSIM account.",
    esSubject: "Your eSIM is ready — {plan}", esPre: "Order {order}: install your eSIM in a few minutes.",
    esTitle: "Your eSIM is ready", esIntro: "Thank you for your purchase. Your eSIM for {plan} is ready to install.",
    order: "Order", plan: "Plan", esOf: "eSIM {n} of {total}",
    esIosBtn: "Install on iPhone",
    esIosHint: "On the iPhone you will use (iOS 17.4 or later): tap the button, or press and hold the QR code and choose “Add eSIM”.",
    esQrAlt: "eSIM QR code",
    esQrHint: "From another screen: open Settings on your phone, choose “Add eSIM” and scan this QR code.",
    esManual: "Manual installation", esSmdp: "SM-DP+ address", esCode: "Activation code",
    esTips: "Good to know",
    esTip1: "Install over Wi-Fi, ideally before you travel.",
    esTip2: "On arrival, turn this line on for mobile data and enable Data Roaming for it.",
    esTip3: "Your plan's validity starts with your first data use in a covered country — installing does not start it.",
    esTip4: "Do not delete the eSIM after installing it: most eSIMs can be downloaded only once.",
    esGuides: "Step-by-step guides:", esManage: "View my eSIMs",
    esTest: "Test eSIM — issued in test mode, it will not connect to a network.",
    rfSubject: "Your refund for order {order}", rfTitle: "Your refund has been processed",
    rfWallet: "We have refunded {amount} for order {order} to your PrimeSIM wallet. The balance is available right away.",
    rfCard: "We have refunded {amount} for order {order} to your original payment method. Depending on your bank, it can take 5–10 business days to appear on your statement.",
    rfFull: "This order has been refunded in full and its eSIM is no longer active.",
    amount: "Amount", rfTo: "Refunded to", rfToWallet: "PrimeSIM wallet", rfToCard: "Original payment method",
    rfBtnWallet: "View my wallet", rfBtnAccount: "View my account",
    wSubject: "Welcome to PrimeSIM", wTitle: "Welcome to PrimeSIM",
    wIntro: "Your account is ready. Here is how PrimeSIM works:",
    w1: "Choose a data plan for your destination.", w2: "Your eSIM arrives instantly as a QR code and installs in a few minutes.",
    w3: "Our support assistant is available 24/7 if you need help.", wBtn: "Browse plans",
  },
  tr: {
    hi: "Merhaba,", hiName: "Merhaba {name},",
    help: "Yardıma mı ihtiyacınız var? Bu e-postayı yanıtlayın veya şuraya göz atın:", helpCenter: "Yardım Merkezi",
    why: "Bu iletiyi PrimeSIM hesabınızdaki bir işlem nedeniyle alıyorsunuz.",
    esSubject: "eSIM'iniz hazır — {plan}", esPre: "Sipariş {order}: eSIM'inizi birkaç dakikada kurun.",
    esTitle: "eSIM'iniz hazır", esIntro: "Satın aldığınız için teşekkür ederiz. {plan} için eSIM'iniz kuruluma hazır.",
    order: "Sipariş", plan: "Paket", esOf: "eSIM {n} / {total}",
    esIosBtn: "iPhone'a kur",
    esIosHint: "Kullanacağınız iPhone'da (iOS 17.4 veya üzeri): düğmeye dokunun ya da QR koda basılı tutup “eSIM Ekle”yi seçin.",
    esQrAlt: "eSIM QR kodu",
    esQrHint: "Başka bir ekrandan: telefonunuzda Ayarlar'ı açın, “eSIM Ekle”yi seçin ve bu QR kodu taratın.",
    esManual: "Elle kurulum", esSmdp: "SM-DP+ adresi", esCode: "Etkinleştirme kodu",
    esTips: "Bilmeniz gerekenler",
    esTip1: "Kurulumu Wi-Fi üzerinden, mümkünse yolculuktan önce yapın.",
    esTip2: "Vardığınızda bu hattı mobil veri için açın ve bu hat için Veri Dolaşımı'nı etkinleştirin.",
    esTip3: "Paket süresi, kapsanan bir ülkede ilk veri kullanımıyla başlar; kurulum süreyi başlatmaz.",
    esTip4: "Kurduktan sonra eSIM'i silmeyin: çoğu eSIM yalnızca bir kez indirilebilir.",
    esGuides: "Adım adım kılavuzlar:", esManage: "eSIM'lerimi görüntüle",
    esTest: "Test eSIM — test modunda üretildi, bir şebekeye bağlanmaz.",
    rfSubject: "{order} numaralı siparişinizin iadesi", rfTitle: "İadeniz gerçekleştirildi",
    rfWallet: "{order} numaralı siparişiniz için {amount} tutarını PrimeSIM cüzdanınıza iade ettik. Bakiye hemen kullanılabilir.",
    rfCard: "{order} numaralı siparişiniz için {amount} tutarını ödeme yaptığınız karta iade ettik. Bankanıza bağlı olarak ekstrenize yansıması 5–10 iş günü sürebilir.",
    rfFull: "Bu siparişin tamamı iade edildi ve eSIM'i artık etkin değil.",
    amount: "Tutar", rfTo: "İade yeri", rfToWallet: "PrimeSIM cüzdanı", rfToCard: "Ödeme yapılan kart",
    rfBtnWallet: "Cüzdanımı görüntüle", rfBtnAccount: "Hesabımı görüntüle",
    wSubject: "PrimeSIM'e hoş geldiniz", wTitle: "PrimeSIM'e hoş geldiniz",
    wIntro: "Hesabınız hazır. PrimeSIM şöyle çalışır:",
    w1: "Gideceğiniz yer için bir veri paketi seçin.", w2: "eSIM'iniz anında QR kod olarak gelir ve birkaç dakikada kurulur.",
    w3: "Yardıma ihtiyacınız olursa destek asistanımız 7/24 hizmetinizde.", wBtn: "Paketlere göz at",
  },
  es: {
    hi: "Hola:", hiName: "Hola, {name}:",
    help: "¿Necesitas ayuda? Responde a este correo o visita nuestro", helpCenter: "Centro de ayuda",
    why: "Recibes este mensaje por una actividad en tu cuenta de PrimeSIM.",
    esSubject: "Tu eSIM está lista — {plan}", esPre: "Pedido {order}: instala tu eSIM en unos minutos.",
    esTitle: "Tu eSIM está lista", esIntro: "Gracias por tu compra. Tu eSIM para {plan} está lista para instalar.",
    order: "Pedido", plan: "Plan", esOf: "eSIM {n} de {total}",
    esIosBtn: "Instalar en iPhone",
    esIosHint: "En el iPhone que vas a usar (iOS 17.4 o posterior): toca el botón, o mantén pulsado el código QR y elige «Añadir eSIM».",
    esQrAlt: "Código QR de la eSIM",
    esQrHint: "Desde otra pantalla: abre Ajustes en tu teléfono, elige «Añadir eSIM» y escanea este código QR.",
    esManual: "Instalación manual", esSmdp: "Dirección SM-DP+", esCode: "Código de activación",
    esTips: "Conviene saber",
    esTip1: "Instálala con Wi-Fi, a ser posible antes de viajar.",
    esTip2: "Al llegar, activa esta línea para los datos móviles y habilita la itinerancia de datos en ella.",
    esTip3: "La validez del plan empieza con el primer uso de datos en un país cubierto; la instalación no la inicia.",
    esTip4: "No elimines la eSIM después de instalarla: la mayoría solo se puede descargar una vez.",
    esGuides: "Guías paso a paso:", esManage: "Ver mis eSIM",
    esTest: "eSIM de prueba: emitida en modo de prueba, no se conectará a ninguna red.",
    rfSubject: "Tu reembolso del pedido {order}", rfTitle: "Tu reembolso se ha procesado",
    rfWallet: "Hemos reembolsado {amount} del pedido {order} a tu monedero PrimeSIM. El saldo está disponible de inmediato.",
    rfCard: "Hemos reembolsado {amount} del pedido {order} a tu método de pago original. Según tu banco, puede tardar entre 5 y 10 días hábiles en aparecer en tu extracto.",
    rfFull: "Este pedido se ha reembolsado por completo y su eSIM ya no está activa.",
    amount: "Importe", rfTo: "Reembolsado a", rfToWallet: "Monedero PrimeSIM", rfToCard: "Método de pago original",
    rfBtnWallet: "Ver mi monedero", rfBtnAccount: "Ver mi cuenta",
    wSubject: "Te damos la bienvenida a PrimeSIM", wTitle: "Te damos la bienvenida a PrimeSIM",
    wIntro: "Tu cuenta está lista. Así funciona PrimeSIM:",
    w1: "Elige un plan de datos para tu destino.", w2: "Tu eSIM llega al instante como código QR y se instala en unos minutos.",
    w3: "Nuestro asistente de soporte está disponible 24/7 si necesitas ayuda.", wBtn: "Ver planes",
  },
  it: {
    hi: "Ciao,", hiName: "Ciao {name},",
    help: "Serve aiuto? Rispondi a questa e-mail o visita il nostro", helpCenter: "Centro assistenza",
    why: "Ricevi questo messaggio per un'attività sul tuo account PrimeSIM.",
    esSubject: "La tua eSIM è pronta — {plan}", esPre: "Ordine {order}: installa la tua eSIM in pochi minuti.",
    esTitle: "La tua eSIM è pronta", esIntro: "Grazie per il tuo acquisto. La tua eSIM per {plan} è pronta per l'installazione.",
    order: "Ordine", plan: "Piano", esOf: "eSIM {n} di {total}",
    esIosBtn: "Installa su iPhone",
    esIosHint: "Sull'iPhone che userai (iOS 17.4 o successivo): tocca il pulsante, oppure tieni premuto il codice QR e scegli “Aggiungi eSIM”.",
    esQrAlt: "Codice QR dell'eSIM",
    esQrHint: "Da un altro schermo: apri Impostazioni sul telefono, scegli “Aggiungi eSIM” e inquadra questo codice QR.",
    esManual: "Installazione manuale", esSmdp: "Indirizzo SM-DP+", esCode: "Codice di attivazione",
    esTips: "Buono a sapersi",
    esTip1: "Installala con il Wi-Fi, possibilmente prima di partire.",
    esTip2: "All'arrivo, attiva questa linea per i dati mobili e abilita il roaming dati per questa linea.",
    esTip3: "La validità del piano inizia con il primo utilizzo di dati in un paese coperto; l'installazione non la fa partire.",
    esTip4: "Non eliminare l'eSIM dopo l'installazione: la maggior parte delle eSIM può essere scaricata una sola volta.",
    esGuides: "Guide passo passo:", esManage: "Vedi le mie eSIM",
    esTest: "eSIM di prova: emessa in modalità test, non si collegherà ad alcuna rete.",
    rfSubject: "Il tuo rimborso per l'ordine {order}", rfTitle: "Il tuo rimborso è stato elaborato",
    rfWallet: "Abbiamo rimborsato {amount} per l'ordine {order} sul tuo portafoglio PrimeSIM. Il saldo è subito disponibile.",
    rfCard: "Abbiamo rimborsato {amount} per l'ordine {order} sul metodo di pagamento originale. A seconda della banca, possono servire 5–10 giorni lavorativi perché compaia sull'estratto conto.",
    rfFull: "Questo ordine è stato rimborsato per intero e la relativa eSIM non è più attiva.",
    amount: "Importo", rfTo: "Rimborsato su", rfToWallet: "Portafoglio PrimeSIM", rfToCard: "Metodo di pagamento originale",
    rfBtnWallet: "Vedi il mio portafoglio", rfBtnAccount: "Vedi il mio account",
    wSubject: "Benvenuto in PrimeSIM", wTitle: "Benvenuto in PrimeSIM",
    wIntro: "Il tuo account è pronto. Ecco come funziona PrimeSIM:",
    w1: "Scegli un piano dati per la tua destinazione.", w2: "La tua eSIM arriva subito come codice QR e si installa in pochi minuti.",
    w3: "Il nostro assistente di supporto è disponibile 24 ore su 24, 7 giorni su 7.", wBtn: "Scopri i piani",
  },
  de: {
    hi: "Hallo,", hiName: "Hallo {name},",
    help: "Brauchen Sie Hilfe? Antworten Sie auf diese E-Mail oder besuchen Sie unser", helpCenter: "Hilfe-Center",
    why: "Sie erhalten diese Nachricht aufgrund einer Aktivität in Ihrem PrimeSIM-Konto.",
    esSubject: "Ihre eSIM ist bereit — {plan}", esPre: "Bestellung {order}: Installieren Sie Ihre eSIM in wenigen Minuten.",
    esTitle: "Ihre eSIM ist bereit", esIntro: "Vielen Dank für Ihren Kauf. Ihre eSIM für {plan} kann jetzt installiert werden.",
    order: "Bestellung", plan: "Tarif", esOf: "eSIM {n} von {total}",
    esIosBtn: "Auf dem iPhone installieren",
    esIosHint: "Auf dem iPhone, das Sie verwenden möchten (iOS 17.4 oder neuer): Tippen Sie auf die Schaltfläche oder halten Sie den QR-Code gedrückt und wählen Sie „eSIM hinzufügen“.",
    esQrAlt: "eSIM-QR-Code",
    esQrHint: "Von einem anderen Bildschirm: Öffnen Sie die Einstellungen Ihres Telefons, wählen Sie „eSIM hinzufügen“ und scannen Sie diesen QR-Code.",
    esManual: "Manuelle Installation", esSmdp: "SM-DP+-Adresse", esCode: "Aktivierungscode",
    esTips: "Gut zu wissen",
    esTip1: "Installieren Sie die eSIM über WLAN, am besten vor der Reise.",
    esTip2: "Schalten Sie nach der Ankunft diese Leitung für mobile Daten ein und aktivieren Sie dafür Daten-Roaming.",
    esTip3: "Die Laufzeit Ihres Tarifs beginnt mit der ersten Datennutzung in einem abgedeckten Land — nicht mit der Installation.",
    esTip4: "Löschen Sie die eSIM nach der Installation nicht: Die meisten eSIMs können nur einmal heruntergeladen werden.",
    esGuides: "Schritt-für-Schritt-Anleitungen:", esManage: "Meine eSIMs ansehen",
    esTest: "Test-eSIM — im Testmodus ausgestellt, sie verbindet sich mit keinem Netz.",
    rfSubject: "Ihre Erstattung für Bestellung {order}", rfTitle: "Ihre Erstattung wurde bearbeitet",
    rfWallet: "Wir haben {amount} für die Bestellung {order} Ihrem PrimeSIM-Guthaben gutgeschrieben. Das Guthaben ist sofort verfügbar.",
    rfCard: "Wir haben {amount} für die Bestellung {order} auf Ihr ursprüngliches Zahlungsmittel erstattet. Je nach Bank kann es 5–10 Werktage dauern, bis der Betrag auf Ihrer Abrechnung erscheint.",
    rfFull: "Diese Bestellung wurde vollständig erstattet; die zugehörige eSIM ist nicht mehr aktiv.",
    amount: "Betrag", rfTo: "Erstattet auf", rfToWallet: "PrimeSIM-Guthaben", rfToCard: "Ursprüngliches Zahlungsmittel",
    rfBtnWallet: "Mein Guthaben ansehen", rfBtnAccount: "Mein Konto ansehen",
    wSubject: "Willkommen bei PrimeSIM", wTitle: "Willkommen bei PrimeSIM",
    wIntro: "Ihr Konto ist bereit. So funktioniert PrimeSIM:",
    w1: "Wählen Sie einen Datentarif für Ihr Reiseziel.", w2: "Ihre eSIM kommt sofort als QR-Code und ist in wenigen Minuten installiert.",
    w3: "Unser Support-Assistent ist rund um die Uhr für Sie da.", wBtn: "Tarife ansehen",
  },
  fr: {
    hi: "Bonjour,", hiName: "Bonjour {name},",
    help: "Besoin d'aide ? Répondez à cet e-mail ou consultez notre", helpCenter: "Centre d'aide",
    why: "Vous recevez ce message à la suite d'une activité sur votre compte PrimeSIM.",
    esSubject: "Votre eSIM est prête — {plan}", esPre: "Commande {order} : installez votre eSIM en quelques minutes.",
    esTitle: "Votre eSIM est prête", esIntro: "Merci pour votre achat. Votre eSIM pour {plan} est prête à être installée.",
    order: "Commande", plan: "Forfait", esOf: "eSIM {n} sur {total}",
    esIosBtn: "Installer sur iPhone",
    esIosHint: "Sur l'iPhone que vous utiliserez (iOS 17.4 ou version ultérieure) : touchez le bouton, ou maintenez le doigt sur le code QR et choisissez « Ajouter une eSIM ».",
    esQrAlt: "Code QR de l'eSIM",
    esQrHint: "Depuis un autre écran : ouvrez les Réglages de votre téléphone, choisissez « Ajouter une eSIM » et scannez ce code QR.",
    esManual: "Installation manuelle", esSmdp: "Adresse SM-DP+", esCode: "Code d'activation",
    esTips: "Bon à savoir",
    esTip1: "Installez-la en Wi-Fi, de préférence avant votre départ.",
    esTip2: "À l'arrivée, activez cette ligne pour les données mobiles et activez l'itinérance des données pour cette ligne.",
    esTip3: "La validité du forfait commence à la première utilisation de données dans un pays couvert ; l'installation ne la déclenche pas.",
    esTip4: "Ne supprimez pas l'eSIM après l'installation : la plupart des eSIM ne peuvent être téléchargées qu'une seule fois.",
    esGuides: "Guides pas à pas :", esManage: "Voir mes eSIM",
    esTest: "eSIM de test — émise en mode test, elle ne se connectera à aucun réseau.",
    rfSubject: "Votre remboursement pour la commande {order}", rfTitle: "Votre remboursement a été traité",
    rfWallet: "Nous avons remboursé {amount} pour la commande {order} sur votre portefeuille PrimeSIM. Le solde est disponible immédiatement.",
    rfCard: "Nous avons remboursé {amount} pour la commande {order} sur votre moyen de paiement d'origine. Selon votre banque, il peut falloir 5 à 10 jours ouvrés pour qu'il apparaisse sur votre relevé.",
    rfFull: "Cette commande a été intégralement remboursée et son eSIM n'est plus active.",
    amount: "Montant", rfTo: "Remboursé sur", rfToWallet: "Portefeuille PrimeSIM", rfToCard: "Moyen de paiement d'origine",
    rfBtnWallet: "Voir mon portefeuille", rfBtnAccount: "Voir mon compte",
    wSubject: "Bienvenue chez PrimeSIM", wTitle: "Bienvenue chez PrimeSIM",
    wIntro: "Votre compte est prêt. Voici comment fonctionne PrimeSIM :",
    w1: "Choisissez un forfait de données pour votre destination.", w2: "Votre eSIM arrive instantanément sous forme de code QR et s'installe en quelques minutes.",
    w3: "Notre assistant d'assistance est disponible 24 h/24 et 7 j/7.", wBtn: "Voir les forfaits",
  },
  ru: {
    hi: "Здравствуйте!", hiName: "Здравствуйте, {name}!",
    help: "Нужна помощь? Ответьте на это письмо или загляните в наш", helpCenter: "Справочный центр",
    why: "Вы получили это сообщение в связи с действием в вашем аккаунте PrimeSIM.",
    esSubject: "Ваша eSIM готова — {plan}", esPre: "Заказ {order}: установите eSIM за несколько минут.",
    esTitle: "Ваша eSIM готова", esIntro: "Спасибо за покупку. Ваша eSIM для тарифа {plan} готова к установке.",
    order: "Заказ", plan: "Тариф", esOf: "eSIM {n} из {total}",
    esIosBtn: "Установить на iPhone",
    esIosHint: "На iPhone, которым вы будете пользоваться (iOS 17.4 или новее): нажмите кнопку либо нажмите и удерживайте QR-код и выберите «Добавить eSIM».",
    esQrAlt: "QR-код eSIM",
    esQrHint: "С другого экрана: откройте «Настройки» на телефоне, выберите «Добавить eSIM» и отсканируйте этот QR-код.",
    esManual: "Установка вручную", esSmdp: "Адрес SM-DP+", esCode: "Код активации",
    esTips: "Полезно знать",
    esTip1: "Устанавливайте eSIM по Wi-Fi, лучше до поездки.",
    esTip2: "По прибытии включите эту линию для мобильных данных и разрешите для неё роуминг данных.",
    esTip3: "Срок действия тарифа начинается с первого использования данных в стране покрытия — установка его не запускает.",
    esTip4: "Не удаляйте eSIM после установки: большинство eSIM можно загрузить только один раз.",
    esGuides: "Пошаговые инструкции:", esManage: "Мои eSIM",
    esTest: "Тестовая eSIM — выпущена в тестовом режиме и не подключится к сети.",
    rfSubject: "Возврат средств по заказу {order}", rfTitle: "Возврат средств выполнен",
    rfWallet: "Мы вернули {amount} по заказу {order} на ваш кошелёк PrimeSIM. Средства доступны сразу.",
    rfCard: "Мы вернули {amount} по заказу {order} на исходный способ оплаты. В зависимости от банка зачисление может занять 5–10 рабочих дней.",
    rfFull: "Заказ возвращён полностью, его eSIM больше не активна.",
    amount: "Сумма", rfTo: "Куда возвращено", rfToWallet: "Кошелёк PrimeSIM", rfToCard: "Исходный способ оплаты",
    rfBtnWallet: "Открыть кошелёк", rfBtnAccount: "Открыть аккаунт",
    wSubject: "Добро пожаловать в PrimeSIM", wTitle: "Добро пожаловать в PrimeSIM",
    wIntro: "Ваш аккаунт готов. Вот как работает PrimeSIM:",
    w1: "Выберите тариф с интернетом для страны поездки.", w2: "eSIM приходит мгновенно в виде QR-кода и устанавливается за несколько минут.",
    w3: "Наш помощник службы поддержки на связи круглосуточно.", wBtn: "Посмотреть тарифы",
  },
  ar: {
    hi: "مرحبًا،", hiName: "مرحبًا {name}،",
    help: "هل تحتاج إلى مساعدة؟ يمكنك الرد على هذه الرسالة أو زيارة", helpCenter: "مركز المساعدة",
    why: "تصلك هذه الرسالة بسبب نشاط في حسابك على PrimeSIM.",
    esSubject: "شريحة eSIM جاهزة — {plan}", esPre: "الطلب {order}: ثبّت شريحة eSIM خلال دقائق.",
    esTitle: "شريحة eSIM جاهزة", esIntro: "شكرًا لشرائك. شريحة eSIM الخاصة بباقة {plan} جاهزة للتثبيت.",
    order: "الطلب", plan: "الباقة", esOf: "eSIM {n} من {total}",
    esIosBtn: "التثبيت على iPhone",
    esIosHint: "على هاتف iPhone الذي ستستخدمه (iOS 17.4 أو أحدث): اضغط على الزر، أو اضغط مطولًا على رمز QR ثم اختر «إضافة eSIM».",
    esQrAlt: "رمز QR لشريحة eSIM",
    esQrHint: "من شاشة أخرى: افتح الإعدادات في هاتفك، اختر «إضافة eSIM» ثم امسح رمز QR هذا.",
    esManual: "التثبيت اليدوي", esSmdp: "عنوان SM-DP+", esCode: "رمز التفعيل",
    esTips: "معلومات مهمة",
    esTip1: "ثبّت الشريحة عبر شبكة Wi-Fi، ويفضّل قبل السفر.",
    esTip2: "عند الوصول، فعّل هذا الخط لبيانات الجوّال وشغّل تجوال البيانات له.",
    esTip3: "تبدأ صلاحية الباقة عند أول استخدام للبيانات في دولة مشمولة بالتغطية، والتثبيت لا يبدأ احتسابها.",
    esTip4: "لا تحذف شريحة eSIM بعد تثبيتها، فمعظم الشرائح يمكن تنزيلها مرة واحدة فقط.",
    esGuides: "أدلة خطوة بخطوة:", esManage: "عرض شرائح eSIM",
    esTest: "شريحة eSIM تجريبية — صدرت في وضع الاختبار ولن تتصل بأي شبكة.",
    rfSubject: "استرداد مبلغ الطلب {order}", rfTitle: "تمت معالجة استرداد المبلغ",
    rfWallet: "أعدنا مبلغ {amount} عن الطلب {order} إلى محفظتك في PrimeSIM. الرصيد متاح فورًا.",
    rfCard: "أعدنا مبلغ {amount} عن الطلب {order} إلى وسيلة الدفع الأصلية. قد يستغرق ظهوره في كشف حسابك من 5 إلى 10 أيام عمل بحسب البنك.",
    rfFull: "تم استرداد مبلغ هذا الطلب بالكامل ولم تعد شريحة eSIM الخاصة به فعّالة.",
    amount: "المبلغ", rfTo: "جهة الاسترداد", rfToWallet: "محفظة PrimeSIM", rfToCard: "وسيلة الدفع الأصلية",
    rfBtnWallet: "عرض محفظتي", rfBtnAccount: "عرض حسابي",
    wSubject: "مرحبًا بك في PrimeSIM", wTitle: "مرحبًا بك في PrimeSIM",
    wIntro: "حسابك جاهز. إليك طريقة عمل PrimeSIM:",
    w1: "اختر باقة بيانات لوجهتك.", w2: "تصلك شريحة eSIM فورًا على شكل رمز QR وتُثبَّت خلال دقائق.",
    w3: "مساعد الدعم متاح على مدار الساعة طوال أيام الأسبوع.", wBtn: "تصفّح الباقات",
  },
  ja: {
    hi: "こんにちは。", hiName: "{name} 様",
    help: "ご不明な点は、このメールに返信いただくか、こちらをご覧ください：", helpCenter: "ヘルプセンター",
    why: "このメールは、PrimeSIMアカウントでのお手続きに関してお送りしています。",
    esSubject: "eSIMの準備ができました — {plan}", esPre: "ご注文 {order}：数分でeSIMをインストールできます。",
    esTitle: "eSIMの準備ができました", esIntro: "ご購入ありがとうございます。{plan} のeSIMをインストールできます。",
    order: "ご注文番号", plan: "プラン", esOf: "eSIM {n} / {total}",
    esIosBtn: "iPhoneにインストール",
    esIosHint: "ご利用になるiPhone（iOS 17.4以降）で、ボタンをタップするか、QRコードを長押しして「eSIMを追加」を選択してください。",
    esQrAlt: "eSIMのQRコード",
    esQrHint: "別の画面から：スマートフォンの「設定」を開き、「eSIMを追加」を選んでこのQRコードを読み取ってください。",
    esManual: "手動でインストール", esSmdp: "SM-DP+アドレス", esCode: "アクティベーションコード",
    esTips: "ご利用のヒント",
    esTip1: "Wi-Fiに接続して、できればご出発前にインストールしてください。",
    esTip2: "到着後、この回線をモバイルデータ通信用にオンにし、データローミングを有効にしてください。",
    esTip3: "プランの有効期間は、対象国で最初にデータ通信を利用した時点から始まります。インストールだけでは始まりません。",
    esTip4: "インストール後はeSIMを削除しないでください。ほとんどのeSIMは一度しかダウンロードできません。",
    esGuides: "手順ガイド：", esManage: "マイeSIMを表示",
    esTest: "テスト用eSIM — テストモードで発行されたため、ネットワークには接続できません。",
    rfSubject: "ご注文 {order} の返金について", rfTitle: "返金が完了しました",
    rfWallet: "ご注文 {order} について、{amount} をPrimeSIMウォレットに返金しました。残高はすぐにご利用いただけます。",
    rfCard: "ご注文 {order} について、{amount} を元のお支払い方法に返金しました。銀行によっては、明細に反映されるまで5〜10営業日かかる場合があります。",
    rfFull: "このご注文は全額返金され、eSIMは無効になりました。",
    amount: "金額", rfTo: "返金先", rfToWallet: "PrimeSIMウォレット", rfToCard: "元のお支払い方法",
    rfBtnWallet: "ウォレットを表示", rfBtnAccount: "アカウントを表示",
    wSubject: "PrimeSIMへようこそ", wTitle: "PrimeSIMへようこそ",
    wIntro: "アカウントの準備ができました。PrimeSIMのご利用方法：",
    w1: "渡航先に合ったデータプランを選びます。", w2: "eSIMはQRコードですぐに届き、数分でインストールできます。",
    w3: "サポートアシスタントが24時間年中無休で対応します。", wBtn: "プランを見る",
  },
  zh: {
    hi: "您好：", hiName: "{name}，您好：",
    help: "需要帮助？请直接回复本邮件，或访问我们的", helpCenter: "帮助中心",
    why: "您收到此邮件，是因为您的 PrimeSIM 账户有相关操作。",
    esSubject: "您的 eSIM 已准备就绪 — {plan}", esPre: "订单 {order}：几分钟即可安装您的 eSIM。",
    esTitle: "您的 eSIM 已准备就绪", esIntro: "感谢您的购买。您的 {plan} eSIM 现在可以安装了。",
    order: "订单", plan: "套餐", esOf: "eSIM {n}/{total}",
    esIosBtn: "在 iPhone 上安装",
    esIosHint: "在您要使用的 iPhone 上（iOS 17.4 或更高版本）：轻点按钮，或长按二维码并选择“添加 eSIM”。",
    esQrAlt: "eSIM 二维码",
    esQrHint: "从另一块屏幕：打开手机的“设置”，选择“添加 eSIM”，然后扫描此二维码。",
    esManual: "手动安装", esSmdp: "SM-DP+ 地址", esCode: "激活码",
    esTips: "温馨提示",
    esTip1: "请连接 Wi-Fi 安装，最好在出发前完成。",
    esTip2: "到达后，请将此号码设为蜂窝数据线路，并为其开启数据漫游。",
    esTip3: "套餐有效期从您在覆盖国家或地区首次使用数据时开始计算，安装本身不会开始计时。",
    esTip4: "安装后请勿删除 eSIM：大多数 eSIM 只能下载一次。",
    esGuides: "分步指南：", esManage: "查看我的 eSIM",
    esTest: "测试 eSIM — 在测试模式下签发，无法连接网络。",
    rfSubject: "订单 {order} 的退款", rfTitle: "您的退款已处理",
    rfWallet: "我们已将订单 {order} 的 {amount} 退回到您的 PrimeSIM 钱包，余额可立即使用。",
    rfCard: "我们已将订单 {order} 的 {amount} 退回到您的原支付方式。视银行而定，可能需要 5–10 个工作日才会显示在账单上。",
    rfFull: "此订单已全额退款，其 eSIM 已停用。",
    amount: "金额", rfTo: "退款至", rfToWallet: "PrimeSIM 钱包", rfToCard: "原支付方式",
    rfBtnWallet: "查看我的钱包", rfBtnAccount: "查看我的账户",
    wSubject: "欢迎使用 PrimeSIM", wTitle: "欢迎使用 PrimeSIM",
    wIntro: "您的账户已准备就绪。PrimeSIM 的使用方式：",
    w1: "为您的目的地选择数据套餐。", w2: "eSIM 会以二维码形式即时送达，几分钟即可安装。",
    w3: "如需帮助，我们的客服助手全天候为您服务。", wBtn: "浏览套餐",
  },
  sr: {
    hi: "Zdravo,", hiName: "Zdravo {name},",
    help: "Potrebna vam je pomoć? Odgovorite na ovaj e-mail ili posetite naš", helpCenter: "Centar za pomoć",
    why: "Ovu poruku dobijate zbog aktivnosti na vašem PrimeSIM nalogu.",
    esSubject: "Vaš eSIM je spreman — {plan}", esPre: "Porudžbina {order}: instalirajte eSIM za nekoliko minuta.",
    esTitle: "Vaš eSIM je spreman", esIntro: "Hvala na kupovini. Vaš eSIM za paket {plan} je spreman za instalaciju.",
    order: "Porudžbina", plan: "Paket", esOf: "eSIM {n} od {total}",
    esIosBtn: "Instaliraj na iPhone",
    esIosHint: "Na iPhone-u koji ćete koristiti (iOS 17.4 ili noviji): dodirnite dugme ili pritisnite i držite QR kod i izaberite „Dodaj eSIM“.",
    esQrAlt: "QR kod za eSIM",
    esQrHint: "Sa drugog ekrana: otvorite Podešavanja na telefonu, izaberite „Dodaj eSIM“ i skenirajte ovaj QR kod.",
    esManual: "Ručna instalacija", esSmdp: "SM-DP+ adresa", esCode: "Aktivacioni kod",
    esTips: "Dobro je znati",
    esTip1: "Instalirajte preko Wi-Fi mreže, najbolje pre putovanja.",
    esTip2: "Po dolasku uključite ovu liniju za mobilne podatke i omogućite roming podataka za nju.",
    esTip3: "Važenje paketa počinje prvim korišćenjem podataka u pokrivenoj zemlji — sama instalacija ga ne pokreće.",
    esTip4: "Ne brišite eSIM nakon instalacije: većina eSIM profila može da se preuzme samo jednom.",
    esGuides: "Vodiči korak po korak:", esManage: "Pogledaj moje eSIM-ove",
    esTest: "Test eSIM — izdat u test režimu, neće se povezati na mrežu.",
    rfSubject: "Povraćaj novca za porudžbinu {order}", rfTitle: "Povraćaj novca je obrađen",
    rfWallet: "Vratili smo {amount} za porudžbinu {order} u vaš PrimeSIM novčanik. Sredstva su odmah dostupna.",
    rfCard: "Vratili smo {amount} za porudžbinu {order} na prvobitni način plaćanja. U zavisnosti od banke, može proći 5–10 radnih dana dok se ne pojavi na izvodu.",
    rfFull: "Za ovu porudžbinu je vraćen ceo iznos i njen eSIM više nije aktivan.",
    amount: "Iznos", rfTo: "Vraćeno na", rfToWallet: "PrimeSIM novčanik", rfToCard: "Prvobitni način plaćanja",
    rfBtnWallet: "Pogledaj novčanik", rfBtnAccount: "Pogledaj nalog",
    wSubject: "Dobro došli u PrimeSIM", wTitle: "Dobro došli u PrimeSIM",
    wIntro: "Vaš nalog je spreman. Evo kako PrimeSIM funkcioniše:",
    w1: "Izaberite paket podataka za svoju destinaciju.", w2: "eSIM stiže odmah kao QR kod i instalira se za nekoliko minuta.",
    w3: "Naš asistent podrške dostupan je 24/7 ako vam zatreba pomoć.", wBtn: "Pogledaj pakete",
  },
  sq: {
    hi: "Përshëndetje,", hiName: "Përshëndetje {name},",
    help: "Keni nevojë për ndihmë? Përgjigjuni këtij e-maili ose vizitoni", helpCenter: "Qendrën e ndihmës",
    why: "Po e merrni këtë mesazh për shkak të një veprimi në llogarinë tuaj PrimeSIM.",
    esSubject: "eSIM-i juaj është gati — {plan}", esPre: "Porosia {order}: instalojeni eSIM-in për pak minuta.",
    esTitle: "eSIM-i juaj është gati", esIntro: "Faleminderit për blerjen. eSIM-i juaj për paketën {plan} është gati për instalim.",
    order: "Porosia", plan: "Paketa", esOf: "eSIM {n} nga {total}",
    esIosBtn: "Instalo në iPhone",
    esIosHint: "Në iPhone-in që do të përdorni (iOS 17.4 ose më i ri): prekni butonin, ose mbani shtypur kodin QR dhe zgjidhni “Shto eSIM”.",
    esQrAlt: "Kodi QR i eSIM-it",
    esQrHint: "Nga një ekran tjetër: hapni Cilësimet në telefon, zgjidhni “Shto eSIM” dhe skanoni këtë kod QR.",
    esManual: "Instalim manual", esSmdp: "Adresa SM-DP+", esCode: "Kodi i aktivizimit",
    esTips: "Mirë të dihet",
    esTip1: "Instalojeni me Wi-Fi, mundësisht para udhëtimit.",
    esTip2: "Kur të mbërrini, aktivizojeni këtë linjë për të dhënat celulare dhe lejoni roaming-un e të dhënave për të.",
    esTip3: "Vlefshmëria e paketës fillon me përdorimin e parë të të dhënave në një vend të mbuluar — instalimi nuk e nis atë.",
    esTip4: "Mos e fshini eSIM-in pas instalimit: shumica e eSIM-eve mund të shkarkohen vetëm një herë.",
    esGuides: "Udhëzues hap pas hapi:", esManage: "Shiko eSIM-et e mia",
    esTest: "eSIM testues — i lëshuar në modalitet testimi, nuk do të lidhet me asnjë rrjet.",
    rfSubject: "Rimbursimi për porosinë {order}", rfTitle: "Rimbursimi juaj u krye",
    rfWallet: "Kemi rimbursuar {amount} për porosinë {order} në portofolin tuaj PrimeSIM. Shuma është menjëherë e disponueshme.",
    rfCard: "Kemi rimbursuar {amount} për porosinë {order} në mënyrën fillestare të pagesës. Në varësi të bankës, mund të duhen 5–10 ditë pune që të shfaqet në pasqyrën tuaj.",
    rfFull: "Kjo porosi është rimbursuar plotësisht dhe eSIM-i i saj nuk është më aktiv.",
    amount: "Shuma", rfTo: "Rimbursuar në", rfToWallet: "Portofoli PrimeSIM", rfToCard: "Mënyra fillestare e pagesës",
    rfBtnWallet: "Shiko portofolin", rfBtnAccount: "Shiko llogarinë",
    wSubject: "Mirë se vini në PrimeSIM", wTitle: "Mirë se vini në PrimeSIM",
    wIntro: "Llogaria juaj është gati. Ja si funksionon PrimeSIM:",
    w1: "Zgjidhni një paketë të dhënash për destinacionin tuaj.", w2: "eSIM-i mbërrin menjëherë si kod QR dhe instalohet për pak minuta.",
    w3: "Asistenti ynë i mbështetjes është i disponueshëm 24/7 nëse ju duhet ndihmë.", wBtn: "Shiko paketat",
  },
};

// ───────────────────────────── helpers ─────────────────────────────
const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
const oneLine = (s: unknown, max = 200) => String(s ?? "").replace(/[\x00-\x1f\x7f\u2028\u2029]+/g, " ").trim().slice(0, max);
const fill = (s: string, vars: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? "");
const isRtl = (l: Locale) => l === "ar";
// Latin runs (codes, order numbers, amounts) inside right-to-left text
const ltrText = (s: string, l: Locale) => (isRtl(l) ? `\u2066${s}\u2069` : s);
const ltrHtml = (s: string) => `<bdi dir="ltr">${esc(s)}</bdi>`;

function safeUrl(u: unknown): string | null {
  try {
    const url = new URL(String(u ?? ""));
    if (url.protocol === "https:" && LINK_HOSTS.includes(url.hostname)) return url.href;
  } catch { /* not a URL */ }
  return null;
}

/** Apple universal link for an LPA string; a stored link is used only if it points to Apple's installer. */
function iosLink(stored: unknown, lpa: string): string | null {
  try {
    const u = new URL(String(stored ?? ""));
    if (u.protocol === "https:" && u.hostname === "esimsetup.apple.com") return u.href;
  } catch { /* build it */ }
  return /^LPA:1\$[A-Za-z0-9.\-]+\$[A-Za-z0-9\-$]*$/.test(lpa) ? IOS_LINK + lpa : null;
}

const money = (v: unknown) => {
  const n = Number(v);
  return Number.isFinite(n) ? `$${n.toFixed(2)} USD` : "";
};

interface Block { html: string; text: string }
const p = (s: string, _l: Locale, htmlOverride?: string): Block => ({
  html: `<p style="margin:0 0 14px;font-size:15px;line-height:1.6;color:${C.ink};">${htmlOverride ?? esc(s)}</p>`,
  text: s + "\n",
});
function button(label: string, url: string): Block {
  return {
    html: `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 16px;"><tr>` +
      `<td align="center" bgcolor="${C.navy}" style="border-radius:10px;background:${C.navy};">` +
      `<a href="${esc(url)}" target="_blank" style="display:inline-block;padding:13px 22px;font-family:${FONT};font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:10px;">${esc(label)}</a>` +
      `</td></tr></table>`,
    text: `${label}: ${url}\n`,
  };
}
function facts(rows: [string, string][], l: Locale): Block {
  const align = isRtl(l) ? "right" : "left";
  return {
    html: `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:0 0 16px;border:1px solid ${C.line};border-radius:10px;">` +
      rows.map(([k, v], i) =>
        `<tr><td style="padding:10px 14px;font-size:13px;color:${C.muted};text-align:${align};${i ? `border-top:1px solid ${C.line};` : ""}">${esc(k)}</td>` +
        `<td style="padding:10px 14px;font-size:14px;font-weight:600;color:${C.ink};text-align:${isRtl(l) ? "left" : "right"};${i ? `border-top:1px solid ${C.line};` : ""}">${ltrHtml(v)}</td></tr>`).join("") +
      `</table>`,
    text: rows.map(([k, v]) => `${k}: ${ltrText(v, l)}`).join("\n") + "\n",
  };
}
function code(label: string, value: string, l: Locale): Block {
  return {
    html: `<p style="margin:0 0 4px;font-size:12px;color:${C.muted};">${esc(label)}</p>` +
      `<p dir="ltr" style="margin:0 0 12px;padding:10px 12px;background:${C.bg};border:1px solid ${C.line};border-radius:8px;font-family:${MONO};font-size:14px;color:${C.ink};word-break:break-all;text-align:left;">${esc(value)}</p>`,
    text: `${label}: ${ltrText(value, l)}\n`,
  };
}
function list(items: string[], l: Locale): Block {
  return {
    html: `<ul style="margin:0 0 16px;padding:${isRtl(l) ? "0 20px 0 0" : "0 0 0 20px"};font-size:14px;line-height:1.6;color:${C.ink};">` +
      items.map((i) => `<li style="margin:0 0 6px;">${esc(i)}</li>`).join("") + `</ul>`,
    text: items.map((i) => `- ${i}`).join("\n") + "\n",
  };
}
const heading = (s: string): Block => ({
  html: `<h2 style="margin:18px 0 8px;font-size:16px;line-height:1.3;color:${C.navy};">${esc(s)}</h2>`,
  text: `\n${s.toUpperCase()}\n`,
});

function layout(l: Locale, t: Strings, subject: string, pre: string, title: string, blocks: Block[]): { html: string; text: string } {
  const dir = isRtl(l) ? "rtl" : "ltr";
  const align = isRtl(l) ? "right" : "left";
  const helpUrl = `${SITE}/help`;
  const html = `<!DOCTYPE html>
<html lang="${l}" dir="${dir}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${esc(subject)}</title>
<style>
body{margin:0;padding:0;background:${C.bg};}
a{color:${C.blue};}
@media only screen and (max-width:620px){.ps-card{padding:22px 18px !important;}.ps-outer{padding:12px 8px !important;}}
</style>
</head>
<body style="margin:0;padding:0;background:${C.bg};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:${C.bg};font-size:1px;line-height:1px;">${esc(pre)}</div>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" bgcolor="${C.bg}" style="background:${C.bg};">
<tr><td class="ps-outer" align="center" style="padding:24px 12px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:600px;font-family:${FONT};" dir="${dir}">
<tr><td bgcolor="${C.navy}" style="background:${C.navy};border-radius:14px 14px 0 0;padding:18px 28px;text-align:${align};">
<a href="${SITE}" target="_blank" style="text-decoration:none;color:#ffffff;font-family:${FONT};font-size:20px;font-weight:700;">
<img src="${LOGO}" width="34" height="33" alt="" style="vertical-align:middle;border:0;background:#ffffff;border-radius:8px;padding:3px;margin:0 8px 0 0;"><span style="vertical-align:middle;">PrimeSIM</span></a>
</td></tr>
<tr><td class="ps-card" bgcolor="#ffffff" style="background:#ffffff;padding:30px 28px 22px;border-left:1px solid ${C.line};border-right:1px solid ${C.line};text-align:${align};">
<h1 style="margin:0 0 14px;font-size:22px;line-height:1.25;color:${C.navy};">${esc(title)}</h1>
${blocks.map((b) => b.html).join("\n")}
</td></tr>
<tr><td bgcolor="#ffffff" style="background:#ffffff;padding:16px 28px 24px;border:1px solid ${C.line};border-top:1px solid ${C.line};border-radius:0 0 14px 14px;text-align:${align};">
<p style="margin:0 0 8px;font-size:13px;line-height:1.5;color:${C.muted};">${esc(t.help)} <a href="${helpUrl}" target="_blank" style="color:${C.blue};">${esc(t.helpCenter)}</a> · <a href="mailto:${SUPPORT_EMAIL}" style="color:${C.blue};"><bdi dir="ltr">${SUPPORT_EMAIL}</bdi></a></p>
<p style="margin:0;font-size:12px;line-height:1.5;color:${C.muted};">${esc(t.why)}<br><bdi dir="ltr">PrimeSIM · ${esc(COMPANY)} · <a href="${SITE}" target="_blank" style="color:${C.muted};">theprimesim.com</a></bdi></p>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
  const text = [
    title, "",
    ...blocks.map((b) => b.text),
    "--",
    `${t.help} ${t.helpCenter}: ${helpUrl} · ${SUPPORT_EMAIL}`,
    t.why,
    `PrimeSIM · ${COMPANY} · ${SITE}`,
  ].join("\n").replace(/\n{3,}/g, "\n\n") + "\n";
  return { html, text };
}

export interface Rendered { subject: string; html: string; text: string; inline: InlineImage[] }
export class TemplateError extends Error {}

type Payload = Record<string, unknown>;

/** Render one e-mail. Throws TemplateError when the template is unknown or its payload is unusable. */
export async function render(template: string, locale: unknown, payload: Payload, toName?: string | null): Promise<Rendered> {
  const l = normLocale(locale);
  const t = T[l];
  const first = oneLine(toName, 60).split(" ")[0];
  const greet = p(first ? fill(t.hiName, { name: first }) : t.hi, l);
  const inline: InlineImage[] = [];
  let subject: string, pre: string, title: string;
  const blocks: Block[] = [greet];

  if (template === "esim_ready") {
    const esims = (Array.isArray(payload.esims) ? payload.esims : []) as Payload[];
    const usable = esims.filter((e) => typeof e?.lpa === "string" && e.lpa.length > 8).slice(0, 10);
    if (!usable.length) throw new TemplateError("esim_ready: no eSIM with an LPA string in payload");
    const plan = oneLine(payload.plan ?? usable[0].plan ?? "eSIM", 120);
    const orderNo = oneLine(payload.order_no, 40);
    subject = fill(t.esSubject, { plan });
    pre = fill(t.esPre, { order: orderNo });
    title = t.esTitle;
    blocks.push(p(fill(t.esIntro, { plan }), l));
    if (usable.some((e) => e.is_test === true)) {
      blocks.push({
        html: `<p style="margin:0 0 14px;padding:10px 12px;background:${C.warnBg};border-radius:8px;font-size:13px;line-height:1.5;color:${C.warnInk};">${esc(t.esTest)}</p>`,
        text: `[!] ${t.esTest}\n`,
      });
    }
    if (orderNo) blocks.push(facts([[t.order, orderNo]], l));

    for (let i = 0; i < usable.length; i++) {
      const e = usable[i];
      const lpa = oneLine(e.lpa, 600);
      const ePlan = oneLine(e.plan ?? plan, 120);
      if (usable.length > 1) blocks.push(heading(fill(t.esOf, { n: String(i + 1), total: String(usable.length) })));
      const rows: [string, string][] = [[t.plan, ePlan]];
      if (e.iccid) rows.push(["ICCID", oneLine(e.iccid, 30)]);
      blocks.push(facts(rows, l));

      const ios = iosLink(e.ios_install_url, lpa);
      if (ios) { blocks.push(button(t.esIosBtn, ios)); blocks.push(p(t.esIosHint, l)); }

      const cid = `qr${i + 1}.${crypto.randomUUID().slice(0, 8)}@primesim`;
      const { png, size } = await qrPng(lpa);
      inline.push({ cid, filename: `primesim-esim-qr-${i + 1}.png`, contentType: "image/png", data: png });
      const shown = Math.min(220, size);
      blocks.push({
        html: `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 10px;"><tr><td bgcolor="#ffffff" style="background:#ffffff;border:1px solid ${C.line};border-radius:12px;padding:10px;">` +
          `<img src="cid:${cid}" width="${shown}" height="${shown}" alt="${esc(t.esQrAlt)}" style="display:block;border:0;width:${shown}px;height:${shown}px;"></td></tr></table>` +
          `<p style="margin:0 0 16px;font-size:13px;line-height:1.5;color:${C.muted};">${esc(t.esQrHint)}</p>`,
        text: `${t.esQrHint}\n(${t.esQrAlt}: ${t.esManual} ↓)\n`,
      });

      const smdp = oneLine(e.smdp_address, 200), mid = oneLine(e.matching_id, 200);
      if (smdp || mid) {
        blocks.push(heading(t.esManual));
        if (smdp) blocks.push(code(t.esSmdp, smdp, l));
        if (mid) blocks.push(code(t.esCode, mid, l));
      } else {
        blocks.push(heading(t.esManual));
        blocks.push(code(t.esCode, lpa, l));
      }
    }
    blocks.push(heading(t.esTips));
    blocks.push(list([t.esTip1, t.esTip2, t.esTip3, t.esTip4], l));
    blocks.push({
      html: `<p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:${C.ink};">${esc(t.esGuides)} <a href="${SITE}/help/install-iphone" target="_blank" style="color:${C.blue};">iPhone</a> · <a href="${SITE}/help/install-android" target="_blank" style="color:${C.blue};">Android</a></p>`,
      text: `${t.esGuides}\n- iPhone: ${SITE}/help/install-iphone\n- Android: ${SITE}/help/install-android\n`,
    });
    blocks.push(button(t.esManage, `${SITE}/esims`));
  } else if (template === "refund_processed") {
    const orderNo = oneLine(payload.order_no, 40);
    const amount = money(payload.amount_usd);
    if (!amount) throw new TemplateError("refund_processed: amount_usd missing");
    const wallet = payload.method === "wallet";
    subject = fill(t.rfSubject, { order: orderNo });
    pre = fill(wallet ? t.rfWallet : t.rfCard, { amount, order: orderNo });
    title = t.rfTitle;
    const tpl = wallet ? t.rfWallet : t.rfCard;
    blocks.push(p(fill(tpl, { amount: ltrText(amount, l), order: ltrText(orderNo, l) }), l,
      fill(esc(tpl), { amount: ltrHtml(amount), order: ltrHtml(orderNo) })));
    const rows: [string, string][] = [[t.amount, amount]];
    if (orderNo) rows.push([t.order, orderNo]);
    if (payload.plan) rows.push([t.plan, oneLine(payload.plan, 120)]);
    blocks.push(facts(rows, l));
    blocks.push({
      html: `<p style="margin:0 0 14px;font-size:14px;line-height:1.6;color:${C.ink};">${esc(t.rfTo)}: <strong>${esc(wallet ? t.rfToWallet : t.rfToCard)}</strong></p>`,
      text: `${t.rfTo}: ${wallet ? t.rfToWallet : t.rfToCard}\n`,
    });
    if (payload.full_refund === true) blocks.push(p(t.rfFull, l));
    blocks.push(wallet ? button(t.rfBtnWallet, `${SITE}/wallet`) : button(t.rfBtnAccount, `${SITE}/account`));
  } else if (template === "welcome") {
    subject = t.wSubject; pre = t.wIntro; title = t.wTitle;
    blocks.push(p(t.wIntro, l));
    blocks.push(list([t.w1, t.w2, t.w3], l));
    blocks.push(button(t.wBtn, SITE));
  } else if (template === "generic") {
    subject = oneLine(payload.subject, 150);
    const body = String(payload.body ?? "").replace(/\r\n?/g, "\n").trim().slice(0, 8000);
    if (!subject || !body) throw new TemplateError("generic: subject and body are required");
    title = oneLine(payload.heading, 120) || subject;
    pre = oneLine(body, 140);
    for (const para of body.split(/\n{2,}/)) blocks.push(p(para.trim(), l, esc(para.trim()).replace(/\n/g, "<br>")));
    const cta = safeUrl(payload.cta_url), label = oneLine(payload.cta_label, 60);
    if (cta && label) blocks.push(button(label, cta));
  } else {
    throw new TemplateError(`unknown template: ${oneLine(template, 40)}`);
  }

  const out = layout(l, t, subject, pre, title, blocks);
  return { subject, html: out.html, text: out.text, inline };
}

/** Example payloads for the "test" action (no real customer data). */
export function samplePayload(template: string): Payload {
  if (template === "esim_ready") {
    return {
      order_no: "PS-TEST-0001", plan: "Turkey · 5 GB · 30 days",
      esims: [{
        plan: "Turkey · 5 GB · 30 days", iccid: "8990000000000000001",
        lpa: "LPA:1$rsp.test.primesim.io$TEST-0000-0000-0000", smdp_address: "rsp.test.primesim.io",
        matching_id: "TEST-0000-0000-0000", is_test: true,
      }],
    };
  }
  if (template === "refund_processed") return { order_no: "PS-TEST-0001", amount_usd: "9.90", method: "wallet", plan: "Turkey · 5 GB · 30 days", full_refund: true };
  if (template === "welcome") return {};
  return {
    subject: "PrimeSIM e-mail test / e-posta testi",
    heading: "E-mail service test",
    body: "This is a test message from the PrimeSIM e-mail service. If you can read it, SMTP delivery works.\n\nBu, PrimeSIM e-posta servisinden gönderilen bir test iletisidir. Bu iletiyi okuyabiliyorsanız SMTP gönderimi çalışıyor.",
  };
}
