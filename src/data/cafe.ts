/**
 * Everything the assistant knows about the cafe besides the menu.
 * Tepi Kala Coffee is fictional: the address, hours and rules below were written for this demo.
 */

export const cafe = {
  name: "Tepi Kala Coffee",
  short: "Tepi Kala",
  assistant: "Kala",
  tagline: { id: "Kopi pelan-pelan di tepi kota.", en: "Slow coffee at the edge of town." },
  city: "Bandung",
  address: "Jl. Kenanga Rindang No. 21, Dago Atas, Bandung",
  landmark: { id: "200 meter setelah gerbang Taman Rindang, di sisi kiri jalan.", en: "200 metres past the Taman Rindang gate, on the left." },
  timezone: "Asia/Jakarta",
  utcOffsetHours: 7,
};

/** Opening hours by day of the week, 0 = Sunday. Times are local (WIB). */
export const hours: Record<number, { open: string; close: string }> = {
  0: { open: "08:00", close: "21:00" },
  1: { open: "08:00", close: "22:00" },
  2: { open: "08:00", close: "22:00" },
  3: { open: "08:00", close: "22:00" },
  4: { open: "08:00", close: "22:00" },
  5: { open: "08:00", close: "23:00" },
  6: { open: "08:00", close: "23:00" },
};

/** The kitchen stops taking food orders this many minutes before closing. */
export const KITCHEN_CLOSES_BEFORE_MIN = 60;

export type AreaId = "indoor" | "teras" | "ruang-kala";

export const areas: { id: AreaId; name: string; seats: number; note: { id: string; en: string } }[] = [
  { id: "indoor", name: "Indoor", seats: 32, note: { id: "Ber-AC, bebas rokok, banyak stopkontak.", en: "Air-conditioned, smoke-free, plenty of power outlets." } },
  { id: "teras", name: "Teras", seats: 20, note: { id: "Semi-outdoor menghadap taman, boleh merokok, ramah hewan peliharaan.", en: "Semi-outdoor facing the garden, smoking allowed, pet-friendly." } },
  { id: "ruang-kala", name: "Ruang Kala", seats: 12, note: { id: "Ruang privat untuk 6 sampai 12 orang, ada TV dan papan tulis. Minimum order Rp 500.000 per 2 jam.", en: "A private room for 6 to 12 people with a TV and whiteboard. Minimum spend Rp 500,000 per 2 hours." } },
];

export const booking = {
  /** Largest party the assistant may book on its own. */
  maxParty: 12,
  privateRoomMin: 6,
  privateRoomMinSpend: 500_000,
  /** Reservations open this many days ahead. */
  daysAhead: 14,
  slotMinutes: 30,
  durationMinutes: 120,
  holdMinutes: 15,
  /** Last seating is this many minutes before closing. */
  lastSeatingBeforeCloseMin: 90,
};

export const pickup = {
  readyMinutes: 15,
  maxItemsPerLine: 10,
  maxLines: 8,
};

export const facts: { id: string; topic: { id: string; en: string }; text: { id: string; en: string } }[] = [
  {
    id: "wifi",
    topic: { id: "WiFi dan kerja", en: "WiFi and working" },
    text: {
      id: "WiFi gratis 100 Mbps, stopkontak di hampir semua meja indoor. Boleh kerja atau nugas seharian; di akhir pekan mohon berbagi meja saat ramai.",
      en: "Free 100 Mbps WiFi and power outlets at most indoor tables. Working all day is welcome; on busy weekends please share larger tables.",
    },
  },
  {
    id: "parkir",
    topic: { id: "Parkir", en: "Parking" },
    text: {
      id: "Parkir gratis: 6 mobil dan sekitar 30 motor. Akhir pekan sore biasanya penuh, jadi lebih aman datang dengan motor atau taksi online.",
      en: "Free parking for 6 cars and about 30 motorbikes. Weekend afternoons fill up, so a motorbike or a ride-hailing car is the safer choice.",
    },
  },
  {
    id: "bayar",
    topic: { id: "Pembayaran", en: "Payment" },
    text: {
      id: "QRIS, kartu debit dan kredit, e-wallet, serta tunai. Harga di menu sudah termasuk pajak, tanpa service charge.",
      en: "QRIS, debit and credit cards, e-wallets and cash. Menu prices include tax, and there is no service charge.",
    },
  },
  {
    id: "halal",
    topic: { id: "Halal", en: "Halal" },
    text: {
      id: "Semua menu tanpa babi dan tanpa alkohol, dan bahan bakunya dari pemasok bersertifikat halal. Sertifikat halal untuk kafe masih dalam proses.",
      en: "Nothing on the menu contains pork or alcohol, and ingredients come from halal-certified suppliers. The cafe's own halal certificate is still in process.",
    },
  },
  {
    id: "fasilitas",
    topic: { id: "Fasilitas", en: "Facilities" },
    text: {
      id: "Mushola, toilet bersih, kursi bayi, dan akses tanpa tangga ke area indoor. Hewan peliharaan boleh di Teras.",
      en: "A prayer room, clean toilets, high chairs and step-free access to the indoor area. Pets are welcome on the Teras.",
    },
  },
  {
    id: "promo",
    topic: { id: "Promo", en: "Offers" },
    text: {
      id: "Pagi Kala: Senin sampai Jumat jam 08.00 sampai 10.00, kopi apa saja ditambah satu croissant Rp 40.000. Rabu Seduh: setiap Rabu, manual brew kedua diskon 50%.",
      en: "Pagi Kala: Monday to Friday, 8 to 10 am, any coffee plus a croissant for Rp 40,000. Rabu Seduh: every Wednesday, the second manual brew is half price.",
    },
  },
  {
    id: "antar",
    topic: { id: "Pesan antar dan pickup", en: "Delivery and pickup" },
    text: {
      id: "Pickup bisa dipesan lewat chat ini dan siap dalam 15 menit, bayar di kasir saat ambil. Pesan antar tersedia lewat aplikasi ojek online dengan nama Tepi Kala Coffee.",
      en: "Pickup can be ordered in this chat and is ready in 15 minutes; pay at the counter. Delivery is available through ride-hailing apps under Tepi Kala Coffee.",
    },
  },
  {
    id: "acara",
    topic: { id: "Acara dan rombongan", en: "Events and groups" },
    text: {
      id: "Rombongan lebih dari 12 orang, ulang tahun, atau sewa seluruh tempat ditangani langsung oleh tim. Tinggalkan nama dan nomor WhatsApp, tim akan menghubungi di jam buka.",
      en: "Groups over 12, birthdays and full-venue hire are handled by the team directly. Leave a name and a WhatsApp number and the team will get back during opening hours.",
    },
  },
  {
    id: "biji",
    topic: { id: "Biji kopi", en: "Beans" },
    text: {
      id: "House blend: 70% Java Preanger dan 30% Flores, disangrai medium setiap Senin. Biji 200 gram dijual Rp 95.000 dan bisa digiling di tempat.",
      en: "House blend: 70% Java Preanger and 30% Flores, medium roast, roasted every Monday. 200 g bags are Rp 95,000 and can be ground on the spot.",
    },
  },
];
