# Tepi Kala ☕

**The barista that never clocks out.**

Asisten chat AI untuk kafe. Tamu bisa bertanya soal menu dan jam buka, minta rekomendasi, reservasi meja, sampai pesan untuk pickup, semuanya lewat satu jendela chat yang terasa seperti WhatsApp. Pemilik kafe menerima hasilnya dalam bentuk tiket yang rapi dan lengkap.

**Demo live: https://tepikala.adfastones.com**

![Tepi Kala: chat di tengah, info kafe di kiri, inbox pemilik di kanan](docs/screenshots/01_desktop.png)

> **Concept project.** Tepi Kala Coffee adalah kafe fiktif. Nama, alamat, menu, dan harga di repo ini rekaan untuk keperluan demo. Reservasi dan pesanan hanya simulasi, tidak ada yang disimpan di server dan tidak ada yang ditagih.

## 🇬🇧 In English

Tepi Kala is a chat assistant for a (fictional) coffee shop in Bandung. Guests ask about the menu and opening hours, get recommendations, book a table and place pickup orders in plain Indonesian or English. The owner gets every reservation and order as a tidy, complete ticket.

A language model writes the replies, but it never decides the facts: table availability, reservation tickets and order totals always come from the cafe's own tools. When the model is unavailable, a keyword-based quick-answer mode takes over with the same tools, so the chat never goes dark. Built with Next.js, TypeScript and Groq.

## Masalah yang diselesaikan

Pemilik kafe kecil menjawab pertanyaan yang sama puluhan kali sehari: "buka sampai jam berapa?", "ada menu vegan?", "bisa reservasi buat 6 orang?". Balasan sering telat karena tangan sedang sibuk di bar, dan reservasi yang masuk lewat chat sering tidak lengkap.

Tepi Kala menjawab seketika, kapan pun, dan baru meneruskan ke pemilik saat sudah jadi sesuatu yang bisa langsung dikerjakan: reservasi dengan nama, tanggal, jam, jumlah orang, dan area, atau pesanan dengan total yang sudah dihitung.

## Yang bisa dicoba

| Coba tulis | Yang terjadi |
| --- | --- |
| "Rekomendasi kopi yang nggak pahit dong" | Kartu menu dengan harga dan deskripsi, bisa langsung dipesan |
| "Reservasi meja buat 4 orang malam ini jam 7" | Jadwal meja dicek. Kalau penuh, muncul pilihan jam terdekat yang tinggal diketuk |
| "Pesan 2 es kopi susu sama 1 croissant buat pickup" | Pesanan dibacakan ulang, total dihitung dari menu, lalu jadi struk dengan jam ambil |
| "Ada menu vegan?", "Bisa bayar pakai QRIS?" | Dijawab dari data kafe, bukan dikarang |
| "Can I book a table for two tomorrow at 4 pm?" | Dijawab dalam bahasa Inggris, dengan alat yang sama |

Setiap reservasi dan pesanan juga muncul di panel **Inbox pemilik**, lengkap dengan pesan siap kirim ke WhatsApp.

![Tampilan mobile](docs/screenshots/02_mobile.png)

## Cara kerjanya

```
Tamu  →  /api/chat  →  Model bahasa (Groq)  ⇄  Alat kafe
                              │                  ├─ check_tables
                              │                  ├─ book_table
                              │                  └─ place_pickup_order
                              ↓
                   Jawaban + kartu (menu, pilihan jam, tiket, struk)
```

- **Model menulis, alat yang memutuskan.** Model memilih kata dan kapan memanggil alat. Ketersediaan meja, kode reservasi, dan total harga selalu dihitung di server dari `src/data/`, jadi tidak ada harga atau jadwal yang dikarang.
- **Dua mode, satu otak.** Dengan `GROQ_API_KEY`, jawaban ditulis model bahasa. Tanpa kunci, atau saat model sedang penuh, mode jawaban cepat (`src/lib/quick.ts`) membaca kata kunci, tanggal, jam, dan nama menu dari pesan, lalu memakai alat yang sama.
- **Hemat token.** Kartu menu dipasang server dari nama item yang disebut model, jadi rekomendasi cukup satu panggilan. Kalau satu model kena limit, permintaan pindah ke model berikutnya tanpa mengulang dari awal.
- **Tidak ada yang disimpan.** Percakapan hanya hidup di browser pengunjung. Server tidak mencatat isi chat.
- **Dijaga.** Hanya situsnya sendiri yang boleh memanggil API, ada batas jumlah pesan per pengunjung, dan asisten menolak topik di luar urusan kafe.

## Struktur

```
src/
├── app/
│   ├── api/chat/route.ts   pintu masuk chat
│   ├── page.tsx, layout.tsx, globals.css
├── components/             tampilan chat, kartu, panel kafe, inbox pemilik
├── data/
│   ├── cafe.ts             jam buka, area, aturan reservasi, info umum
│   └── menu.ts             menu, harga, label rasa, alergen
└── lib/
    ├── agent.ts            mode AI: model bahasa + pemanggilan alat
    ├── quick.ts            mode jawaban cepat
    ├── parse.ts            membaca tanggal, jam, jumlah orang, dan pesanan dari kalimat
    ├── tools.ts            jadwal meja, reservasi, pesanan pickup
    ├── prompt.ts           pengetahuan dan aturan untuk model
    └── guard.ts            pembatas akses dan jumlah pesan
tests/                      aturan meja, pesanan, parser, dan percakapan utuh
```

## Menjalankan di komputer sendiri

```bash
npm install
npm run dev        # http://localhost:3000
npm test
npm run typecheck
```

Butuh Node.js 22 atau lebih baru. Tanpa pengaturan apa pun, asisten berjalan di mode jawaban cepat. Untuk jawaban AI, salin `.env.example` menjadi `.env.local` dan isi `GROQ_API_KEY`.

## Memakainya untuk kafe lain

Semua yang diketahui asisten ada di dua file:

| Yang diubah | File |
| --- | --- |
| Nama, alamat, jam buka, area, aturan reservasi, info umum | `src/data/cafe.ts` |
| Menu, harga, deskripsi, label rasa, alergen | `src/data/menu.ts` |

Tampilan, pengetahuan model, mode jawaban cepat, dan tes semuanya membaca dari sana. Di proyek sungguhan, fungsi di `src/lib/tools.ts` disambungkan ke sistem yang sudah dipakai pemilik: Google Sheets, aplikasi kasir, atau WhatsApp Business.

## Stack

Next.js 16 (App Router) · React 19 · TypeScript · CSS polos · Groq (`openai/gpt-oss-120b`) · Vercel

## Lisensi

Hak cipta dilindungi, bukan open source. Lihat [LICENSE](LICENSE). Font: Fraunces dan Plus Jakarta Sans (SIL Open Font License).
