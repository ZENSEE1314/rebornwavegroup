// The usual duties of a job, listed when the admin picks the role in the contract / letter of appointment form; the admin adds or removes lines after.
// Matching is on the job's name (any language), so "Cashier", "收银员" and "Kasir" all find the same list.
import type { ContractLang } from "./staffContract";

type Duties = Record<ContractLang, string[]>;

interface RoleDuties { match: RegExp; duties: Duties }

const ROLES: RoleDuties[] = [
  {
    match: /cashier|收银|kasir/i,
    duties: {
      en: ["Open and close the till and count the cash drawer at the start and end of the shift", "Ring up orders, take payment (cash, card, credits) and give correct change and receipts", "Check bills with the customer before payment and apply only the discounts the manager allows", "Report differences in the cash count and any refund or void to the manager", "Keep the counter clean and tidy and greet every customer politely"],
      zh: ["班次开始和结束时开关收银机并清点钱箱现金", "录入订单、收款（现金、刷卡、储值）并准确找零、出具收据", "付款前与顾客核对账单，仅使用经理允许的折扣", "向经理报告现金差异以及任何退款或作废", "保持收银台整洁，礼貌问候每位顾客"],
      id: ["Membuka dan menutup kasir serta menghitung uang di laci pada awal dan akhir shift", "Memasukkan pesanan, menerima pembayaran (tunai, kartu, kredit) dan memberi kembalian serta struk yang benar", "Mencocokkan tagihan dengan pelanggan sebelum bayar dan hanya memberi diskon yang diizinkan manajer", "Melaporkan selisih hitungan kas serta setiap refund atau pembatalan kepada manajer", "Menjaga meja kasir tetap bersih dan rapi serta menyapa setiap pelanggan dengan sopan"],
    },
  },
  {
    match: /waiter|waitress|server|service staff|服务员|侍应|pelayan|waiters/i,
    duties: {
      en: ["Greet guests, show them to their table and explain the menu and promotions", "Take orders accurately and send them to the bar or kitchen", "Serve food and drinks promptly and check that guests are happy", "Keep tables clean, clear plates and glasses and reset tables for the next guests", "Bring the bill and report any complaint or problem to the supervisor"],
      zh: ["迎接客人、引座并介绍菜单和优惠", "准确记录点单并送至吧台或厨房", "及时上菜上酒并关注客人是否满意", "保持桌面整洁，收走餐具和杯子并为下一批客人摆台", "递送账单，并向主管报告任何投诉或问题"],
      id: ["Menyambut tamu, mengantar ke meja, dan menjelaskan menu serta promo", "Mencatat pesanan dengan benar dan meneruskannya ke bar atau dapur", "Menyajikan makanan dan minuman dengan cepat dan memastikan tamu puas", "Menjaga meja tetap bersih, membersihkan piring dan gelas, dan menata ulang meja untuk tamu berikutnya", "Mengantar tagihan dan melaporkan keluhan atau masalah kepada supervisor"],
    },
  },
  {
    match: /bartender|barista|bar staff|调酒|酒保|吧台/i,
    duties: {
      en: ["Prepare and serve drinks and cocktails to the Company's recipes and standards", "Check the age of guests and refuse service to anyone who is too drunk or underage", "Keep the bar, glasses and equipment clean and the stock of ice, fruit and mixers ready", "Count the bar stock at the start and end of the shift and report any shortage or breakage", "Follow the Company's pouring and free-drink rules"],
      zh: ["按公司配方和标准调制并供应饮品和鸡尾酒", "核对客人年龄，拒绝向醉酒或未成年人供酒", "保持吧台、杯具和设备清洁，备好冰块、水果和调酒材料", "班次开始和结束时清点吧台库存，并报告短缺或破损", "遵守公司的倒酒量和赠酒规定"],
      id: ["Menyiapkan dan menyajikan minuman dan koktail sesuai resep dan standar Perusahaan", "Memeriksa usia tamu dan menolak melayani tamu yang terlalu mabuk atau di bawah umur", "Menjaga bar, gelas, dan peralatan tetap bersih serta menyiapkan es, buah, dan bahan campuran", "Menghitung stok bar di awal dan akhir shift serta melaporkan kekurangan atau barang pecah", "Mengikuti aturan takaran dan minuman gratis Perusahaan"],
    },
  },
  {
    match: /host|hostess|receptionist|reception|guest relation|前台|迎宾|resepsionis/i,
    duties: {
      en: ["Welcome guests, check bookings and show them to their table or room", "Answer calls and messages and take bookings correctly", "Keep the entrance and waiting area clean and orderly", "Tell guests about the facilities, prices and promotions", "Pass complaints and special requests to the manager"],
      zh: ["迎接客人、核对预订并引导至桌位或包间", "接听电话和消息并准确记录预订", "保持入口和等候区整洁有序", "向客人介绍设施、价格和优惠", "将投诉和特殊要求转告经理"],
      id: ["Menyambut tamu, memeriksa reservasi, dan mengantar ke meja atau ruangan", "Menjawab telepon dan pesan serta mencatat reservasi dengan benar", "Menjaga pintu masuk dan area tunggu tetap bersih dan rapi", "Menjelaskan fasilitas, harga, dan promo kepada tamu", "Meneruskan keluhan dan permintaan khusus kepada manajer"],
    },
  },
  {
    match: /manager|supervisor|captain|主管|经理|领班|manajer|kepala/i,
    duties: {
      en: ["Run the shift and make sure staff are in place and follow the Company's rules", "Look after guest service and handle complaints and problems", "Approve discounts, refunds and voids within the limits the Company sets", "Check stock, cash and the day's closing report and report any difference", "Train and coach staff, and report attendance and performance to the owner"],
      zh: ["管理班次，确保员工到岗并遵守公司规定", "负责客人服务并处理投诉和问题", "在公司规定的权限内批准折扣、退款和作废", "检查库存、现金和当日结账报告，并报告任何差异", "培训和指导员工，并向老板汇报出勤和表现"],
      id: ["Memimpin shift dan memastikan staf berada di posnya serta mengikuti aturan Perusahaan", "Mengawasi layanan tamu dan menangani keluhan serta masalah", "Menyetujui diskon, refund, dan pembatalan sesuai batas yang ditetapkan Perusahaan", "Memeriksa stok, kas, dan laporan penutupan harian serta melaporkan setiap selisih", "Melatih dan membimbing staf serta melaporkan kehadiran dan kinerja kepada pemilik"],
    },
  },
  {
    match: /security|guard|bouncer|保安|保镖|satpam|keamanan/i,
    duties: {
      en: ["Guard the premises and watch the entrance, car park and floor during the whole shift", "Check guests at the door and refuse entry to anyone who breaks the Company's rules", "Keep order, calm disputes politely and call the manager or the police when needed", "Check that doors, windows, lights and alarms are secure at opening and closing", "Write down incidents in the log and report them to the manager"],
      zh: ["整个班次内守卫场所，看管入口、停车场和场内", "在门口检查客人，拒绝违反公司规定者入场", "维持秩序，礼貌化解纠纷，必要时通知经理或报警", "开门和关门时检查门窗、灯光和警报是否安全", "将事件记入记录并向经理报告"],
      id: ["Menjaga lokasi dan mengawasi pintu masuk, area parkir, dan lantai sepanjang shift", "Memeriksa tamu di pintu dan menolak masuk bagi yang melanggar aturan Perusahaan", "Menjaga ketertiban, menenangkan perselisihan dengan sopan, dan menghubungi manajer atau polisi bila perlu", "Memastikan pintu, jendela, lampu, dan alarm aman saat buka dan tutup", "Mencatat kejadian dalam buku log dan melaporkannya kepada manajer"],
    },
  },
  {
    match: /clean|housekeep|janitor|cleaner|保洁|清洁|kebersihan|petugas kebersihan/i,
    duties: {
      en: ["Clean floors, toilets, rooms, tables and common areas to the Company's standard", "Empty bins and keep supplies of soap, tissue and cleaning materials ready", "Clean and reset rooms between guests", "Report damage, spills and anything lost or left behind", "Use cleaning chemicals and equipment safely"],
      zh: ["按公司标准清洁地面、洗手间、包间、桌面和公共区域", "清倒垃圾桶，备好肥皂、纸巾和清洁用品", "在客人之间清洁并整理包间", "报告损坏、洒漏以及遗失或遗留的物品", "安全使用清洁剂和设备"],
      id: ["Membersihkan lantai, toilet, ruangan, meja, dan area umum sesuai standar Perusahaan", "Mengosongkan tempat sampah dan menyiapkan sabun, tisu, dan bahan pembersih", "Membersihkan dan menata ulang ruangan di antara tamu", "Melaporkan kerusakan, tumpahan, dan barang hilang atau tertinggal", "Menggunakan bahan dan alat pembersih dengan aman"],
    },
  },
  {
    match: /chef|cook|kitchen|厨师|厨房|koki|dapur/i,
    duties: {
      en: ["Prepare and cook dishes to the Company's recipes, portions and quality", "Keep the kitchen, tools and storage clean and follow food-safety rules", "Check stock and freshness of ingredients and tell the manager what to order", "Send out orders on time and in the right order", "Reduce waste and report any breakage or equipment problem"],
      zh: ["按公司的食谱、份量和品质制作菜品", "保持厨房、工具和储存区清洁，遵守食品安全规定", "检查食材库存和新鲜度，并告知经理需要订购的物品", "按时、按顺序出菜", "减少浪费，并报告任何破损或设备问题"],
      id: ["Menyiapkan dan memasak hidangan sesuai resep, porsi, dan mutu Perusahaan", "Menjaga dapur, alat, dan tempat penyimpanan tetap bersih serta mengikuti aturan keamanan pangan", "Memeriksa stok dan kesegaran bahan dan memberi tahu manajer apa yang perlu dipesan", "Mengeluarkan pesanan tepat waktu dan sesuai urutan", "Mengurangi pemborosan dan melaporkan kerusakan atau masalah peralatan"],
    },
  },
  {
    match: /sales|promoter|marketing|销售|推广|营销|penjualan|pemasaran/i,
    duties: {
      en: ["Promote the Company's services, packages and events to guests and new customers", "Take bookings and sell packages and memberships correctly", "Follow up with customers and keep their details up to date", "Reach the sales targets the Company sets", "Report customer feedback and new ideas to the manager"],
      zh: ["向客人和新客户推广公司的服务、套餐和活动", "准确接受预订并销售套餐和会员", "跟进客户并保持其资料最新", "完成公司设定的销售目标", "向经理反馈客户意见和新想法"],
      id: ["Mempromosikan layanan, paket, dan acara Perusahaan kepada tamu dan pelanggan baru", "Menerima reservasi dan menjual paket serta keanggotaan dengan benar", "Menindaklanjuti pelanggan dan menjaga data mereka tetap terbaru", "Mencapai target penjualan yang ditetapkan Perusahaan", "Melaporkan masukan pelanggan dan ide baru kepada manajer"],
    },
  },
  {
    match: /beauty|therapist|spa|massage|hair|stylist|美容|按摩|理发|发型|terapis|kecantikan|penata rambut/i,
    duties: {
      en: ["Give treatments to the Company's standard and the customer's agreed service", "Keep the treatment room, tools and linen clean and hygienic", "Greet customers, explain the service and its price before starting", "Record each service correctly on the bill", "Report product stock, damage and customer concerns to the manager"],
      zh: ["按公司标准和客户确认的项目提供服务", "保持服务间、工具和布草清洁卫生", "迎接客户，开始前说明服务内容和价格", "在账单上准确记录每项服务", "向经理报告产品库存、损坏和客户关注的问题"],
      id: ["Memberikan perawatan sesuai standar Perusahaan dan layanan yang disepakati pelanggan", "Menjaga ruang perawatan, alat, dan linen tetap bersih dan higienis", "Menyambut pelanggan serta menjelaskan layanan dan harganya sebelum mulai", "Mencatat setiap layanan dengan benar pada tagihan", "Melaporkan stok produk, kerusakan, dan keluhan pelanggan kepada manajer"],
    },
  },
  {
    match: /stock|store ?keeper|warehouse|inventory|purchas|库存|仓库|采购|gudang|persediaan/i,
    duties: {
      en: ["Receive deliveries, check them against the order and record them in the stock", "Store goods correctly and use the oldest stock first", "Count the stock regularly and report any difference or loss", "Tell the manager when items are running low", "Keep the store room clean and locked"],
      zh: ["验收送货并与订单核对，登记入库", "正确存放货物，先进先出", "定期盘点库存，并报告差异或损失", "库存不足时通知经理", "保持库房整洁并上锁"],
      id: ["Menerima kiriman, mencocokkannya dengan pesanan, dan mencatatnya dalam stok", "Menyimpan barang dengan benar dan memakai stok terlama lebih dulu", "Menghitung stok secara berkala dan melaporkan selisih atau kehilangan", "Memberi tahu manajer saat barang hampir habis", "Menjaga gudang tetap bersih dan terkunci"],
    },
  },
  {
    match: /driver|司机|supir|sopir/i,
    duties: {
      en: ["Drive the Company's vehicle safely and follow the traffic laws", "Take guests, staff or goods where the Company asks, on time", "Keep the vehicle clean and report any fault or accident at once", "Keep the vehicle documents and fuel receipts"],
      zh: ["安全驾驶公司车辆并遵守交通法规", "按公司安排准时接送客人、员工或货物", "保持车辆清洁，发现故障或事故立即报告", "保管车辆证件和燃油单据"],
      id: ["Mengemudikan kendaraan Perusahaan dengan aman dan mematuhi aturan lalu lintas", "Mengantar tamu, staf, atau barang sesuai permintaan Perusahaan dengan tepat waktu", "Menjaga kendaraan tetap bersih dan segera melaporkan kerusakan atau kecelakaan", "Menyimpan dokumen kendaraan dan struk bahan bakar"],
    },
  },
];

const GENERAL: Duties = {
  en: ["Do the work of the role as the manager assigns, to the Company's standard", "Greet customers and colleagues politely and help them", "Keep the work area clean and tidy", "Follow the Company's rules, working hours and safety instructions", "Report problems, damage or complaints to the manager"],
  zh: ["按经理安排并依公司标准完成本职位的工作", "礼貌对待并协助客人和同事", "保持工作区域整洁", "遵守公司的规定、工作时间和安全指示", "向经理报告问题、损坏或投诉"],
  id: ["Mengerjakan tugas jabatan sesuai arahan manajer dan standar Perusahaan", "Menyapa dan membantu pelanggan serta rekan kerja dengan sopan", "Menjaga area kerja tetap bersih dan rapi", "Mengikuti aturan, jam kerja, dan petunjuk keselamatan Perusahaan", "Melaporkan masalah, kerusakan, atau keluhan kepada manajer"],
};

// The usual duties of the job as lines starting with "- ", in the contract's language. An unknown job gets the general list.
export function dutiesForRole(jobTitle: string, lang: ContractLang): string {
  const found = ROLES.find((role) => role.match.test(jobTitle));
  return (found ? found.duties : GENERAL)[lang].map((line) => `- ${line}`).join("\n");
}
