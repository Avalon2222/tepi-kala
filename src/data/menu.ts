export type Category = "kopi" | "manual-brew" | "non-kopi" | "makanan" | "camilan" | "pastry";

export type Tag =
  | "signature"
  | "manis"
  | "tidak-pahit"
  | "strong"
  | "tanpa-kafein"
  | "vegan"
  | "vegetarian"
  | "pedas"
  | "dingin"
  | "panas"
  | "segar"
  | "mengenyangkan"
  | "berbagi";

export type Allergen = "susu" | "kacang" | "gluten" | "telur" | "ikan";

export type MenuItem = {
  id: string;
  name: string;
  category: Category;
  /** Price in rupiah. */
  price: number;
  desc: { id: string; en: string };
  tags: Tag[];
  allergens: Allergen[];
  /** Other ways guests ask for it. Used by the quick-answer mode. */
  aliases?: string[];
};

export const categories: { id: Category; label: { id: string; en: string } }[] = [
  { id: "kopi", label: { id: "Kopi", en: "Coffee" } },
  { id: "manual-brew", label: { id: "Manual brew", en: "Manual brew" } },
  { id: "non-kopi", label: { id: "Non-kopi", en: "Not coffee" } },
  { id: "makanan", label: { id: "Makanan", en: "Mains" } },
  { id: "camilan", label: { id: "Camilan", en: "Snacks" } },
  { id: "pastry", label: { id: "Pastry & dessert", en: "Pastry & dessert" } },
];

export const tagLabels: Record<Tag, { id: string; en: string }> = {
  signature: { id: "Andalan", en: "Signature" },
  manis: { id: "Manis", en: "Sweet" },
  "tidak-pahit": { id: "Tidak pahit", en: "Not bitter" },
  strong: { id: "Strong", en: "Strong" },
  "tanpa-kafein": { id: "Tanpa kafein", en: "Caffeine-free" },
  vegan: { id: "Vegan", en: "Vegan" },
  vegetarian: { id: "Vegetarian", en: "Vegetarian" },
  pedas: { id: "Pedas", en: "Spicy" },
  dingin: { id: "Dingin", en: "Iced" },
  panas: { id: "Panas", en: "Hot" },
  segar: { id: "Segar", en: "Refreshing" },
  mengenyangkan: { id: "Mengenyangkan", en: "Filling" },
  berbagi: { id: "Enak buat berbagi", en: "Good for sharing" },
};

export const allergenLabels: Record<Allergen, { id: string; en: string }> = {
  susu: { id: "susu", en: "dairy" },
  kacang: { id: "kacang", en: "nuts" },
  gluten: { id: "gluten", en: "gluten" },
  telur: { id: "telur", en: "egg" },
  ikan: { id: "ikan", en: "fish" },
};

/** Changes a guest can ask for on any drink. Prices in rupiah. */
export const extras = [
  { id: "oat", label: { id: "Ganti susu oat", en: "Swap to oat milk" }, price: 8000 },
  { id: "shot", label: { id: "Tambah espresso shot", en: "Extra espresso shot" }, price: 6000 },
  { id: "less-sugar", label: { id: "Less sugar atau tanpa gula", en: "Less sugar or no sugar" }, price: 0 },
];

export const menu: MenuItem[] = [
  /* ---------- kopi ---------- */
  {
    id: "es-kopi-susu-kala",
    name: "Es Kopi Susu Kala",
    category: "kopi",
    price: 26000,
    desc: {
      id: "Espresso house blend, susu segar, dan gula aren Garut. Minuman yang paling sering dipesan di sini.",
      en: "House-blend espresso, fresh milk and Garut palm sugar. The most ordered drink in the house.",
    },
    tags: ["signature", "manis", "tidak-pahit", "dingin"],
    allergens: ["susu"],
    aliases: ["kopi susu", "es kopsus", "kopsus", "kopi susu gula aren", "kopi gula aren", "es kopi susu"],
  },
  {
    id: "kopi-susu-pandan",
    name: "Kopi Susu Pandan",
    category: "kopi",
    price: 28000,
    desc: {
      id: "Kopi susu dengan sirup pandan buatan sendiri. Wangi, creamy, manisnya pas.",
      en: "Milk coffee with house-made pandan syrup. Fragrant, creamy, gently sweet.",
    },
    tags: ["manis", "tidak-pahit", "dingin"],
    allergens: ["susu"],
    aliases: ["pandan latte", "kopi pandan"],
  },
  {
    id: "americano",
    name: "Americano",
    category: "kopi",
    price: 24000,
    desc: { id: "Double shot espresso dengan air. Bisa panas atau dingin, tanpa gula.", en: "A double espresso over water. Hot or iced, unsweetened." },
    tags: ["strong", "vegan", "panas", "dingin"],
    allergens: [],
    aliases: ["kopi hitam", "black coffee", "long black", "es americano", "iced americano"],
  },
  {
    id: "espresso",
    name: "Espresso",
    category: "kopi",
    price: 20000,
    desc: { id: "Double shot house blend: cokelat, karamel, sedikit jeruk.", en: "A double shot of the house blend: chocolate, caramel, a hint of citrus." },
    tags: ["strong", "vegan", "panas"],
    allergens: [],
  },
  {
    id: "cappuccino",
    name: "Cappuccino",
    category: "kopi",
    price: 30000,
    desc: { id: "Espresso, susu steam, dan foam tebal. Rasa kopinya masih terasa jelas.", en: "Espresso, steamed milk and a thick foam. The coffee still comes through." },
    tags: ["panas", "dingin"],
    allergens: ["susu"],
  },
  {
    id: "caffe-latte",
    name: "Caffe Latte",
    category: "kopi",
    price: 30000,
    desc: { id: "Espresso dengan susu yang lebih banyak. Lembut dan ringan.", en: "Espresso with more milk. Soft and easy." },
    tags: ["tidak-pahit", "panas", "dingin"],
    allergens: ["susu"],
    aliases: ["latte", "cafe latte", "kopi latte", "es latte", "iced latte"],
  },
  {
    id: "sea-salt-caramel-latte",
    name: "Sea Salt Caramel Latte",
    category: "kopi",
    price: 34000,
    desc: { id: "Latte dengan saus karamel dan sejumput garam laut. Manis gurih.", en: "A latte with caramel sauce and a pinch of sea salt. Sweet and savoury." },
    tags: ["manis", "tidak-pahit", "panas", "dingin"],
    allergens: ["susu"],
    aliases: ["caramel latte", "karamel latte", "salted caramel"],
  },
  {
    id: "mocha-kala",
    name: "Mocha Kala",
    category: "kopi",
    price: 34000,
    desc: { id: "Espresso, cokelat hitam 65%, dan susu. Cocok untuk yang baru mulai minum kopi.", en: "Espresso, 65% dark chocolate and milk. A good first coffee." },
    tags: ["manis", "tidak-pahit", "panas", "dingin"],
    allergens: ["susu"],
    aliases: ["mocha", "moka", "mochaccino", "kopi cokelat", "kopi coklat"],
  },
  {
    id: "cold-brew-jeruk",
    name: "Cold Brew Jeruk",
    category: "kopi",
    price: 32000,
    desc: { id: "Cold brew 16 jam dengan perasan jeruk Medan dan soda. Segar, tanpa susu.", en: "16-hour cold brew with fresh orange and soda. Bright, no milk." },
    tags: ["segar", "vegan", "dingin"],
    allergens: [],
    aliases: ["cold brew", "kopi jeruk", "orange cold brew"],
  },

  /* ---------- manual brew ---------- */
  {
    id: "v60-gayo-wine",
    name: "V60 Gayo Wine",
    category: "manual-brew",
    price: 35000,
    desc: { id: "Aceh Gayo proses wine. Asam buah beri, body tebal, aftertaste panjang.", en: "Aceh Gayo, wine process. Berry acidity, heavy body, long finish." },
    tags: ["strong", "vegan", "panas"],
    allergens: [],
    aliases: ["gayo", "v60 gayo", "kopi gayo"],
  },
  {
    id: "v60-java-halu",
    name: "V60 Java Halu Natural",
    category: "manual-brew",
    price: 38000,
    desc: { id: "Biji dari Gunung Halu, Bandung Barat. Manis seperti pisang dan gula merah, asamnya lembut.", en: "Beans from Mount Halu, West Bandung. Banana and brown-sugar sweetness, soft acidity." },
    tags: ["signature", "vegan", "panas"],
    allergens: [],
    aliases: ["halu", "java halu", "v60 halu", "kopi bandung"],
  },
  {
    id: "japanese-iced-bajawa",
    name: "Japanese Iced Flores Bajawa",
    category: "manual-brew",
    price: 36000,
    desc: { id: "Flores Bajawa diseduh langsung di atas es. Bersih, floral, sedikit cokelat.", en: "Flores Bajawa brewed straight over ice. Clean, floral, lightly chocolatey." },
    tags: ["segar", "vegan", "dingin"],
    allergens: [],
    aliases: ["japanese iced", "bajawa", "flores", "es v60"],
  },

  /* ---------- non-kopi ---------- */
  {
    id: "matcha-latte",
    name: "Matcha Latte",
    category: "non-kopi",
    price: 32000,
    desc: { id: "Matcha Uji dengan susu segar. Creamy, tidak terlalu manis.", en: "Uji matcha with fresh milk. Creamy and not too sweet." },
    tags: ["tidak-pahit", "panas", "dingin"],
    allergens: ["susu"],
    aliases: ["matcha", "green tea latte", "es matcha"],
  },
  {
    id: "cokelat-rindang",
    name: "Cokelat Rindang",
    category: "non-kopi",
    price: 30000,
    desc: { id: "Cokelat hitam 65% dari Jawa Timur dengan susu. Kental, favorit anak-anak.", en: "65% East Java dark chocolate with milk. Thick, and a favourite with kids." },
    tags: ["manis", "tanpa-kafein", "panas", "dingin"],
    allergens: ["susu"],
    aliases: ["cokelat", "coklat", "chocolate", "hot chocolate", "es cokelat", "es coklat"],
  },
  {
    id: "teh-sereh-lemon",
    name: "Teh Sereh Lemon",
    category: "non-kopi",
    price: 22000,
    desc: { id: "Teh hitam, sereh segar, lemon, dan madu. Enak panas maupun dingin.", en: "Black tea, fresh lemongrass, lemon and honey. Good hot or iced." },
    tags: ["segar", "vegetarian", "panas", "dingin"],
    allergens: [],
    aliases: ["teh", "tea", "lemon tea", "es teh", "teh lemon", "teh sereh"],
  },
  {
    id: "es-rosella-leci",
    name: "Es Rosella Leci",
    category: "non-kopi",
    price: 26000,
    desc: { id: "Seduhan bunga rosella, leci, dan soda. Asam manis, warnanya merah cantik.", en: "Rosella flower infusion, lychee and soda. Sweet-sour and bright red." },
    tags: ["segar", "manis", "tanpa-kafein", "vegan", "dingin"],
    allergens: [],
    aliases: ["rosella", "leci", "lychee", "es leci"],
  },
  {
    id: "susu-jahe-aren",
    name: "Susu Jahe Aren",
    category: "non-kopi",
    price: 24000,
    desc: { id: "Susu hangat, jahe merah, dan gula aren. Teman hujan Bandung.", en: "Warm milk, red ginger and palm sugar. Made for rainy Bandung evenings." },
    tags: ["manis", "tanpa-kafein", "panas"],
    allergens: ["susu"],
    aliases: ["susu jahe", "jahe", "ginger milk", "wedang"],
  },

  /* ---------- makanan ---------- */
  {
    id: "nasi-goreng-kampung",
    name: "Nasi Goreng Kampung Kala",
    category: "makanan",
    price: 38000,
    desc: { id: "Nasi goreng terasi dengan ayam suwir, telur mata sapi, dan kerupuk. Level pedas bisa diatur.", en: "Shrimp-paste fried rice with shredded chicken, a fried egg and crackers. Heat level on request." },
    tags: ["signature", "pedas", "mengenyangkan"],
    allergens: ["telur", "ikan"],
    aliases: ["nasi goreng", "nasgor", "fried rice"],
  },
  {
    id: "rice-bowl-sambal-matah",
    name: "Rice Bowl Ayam Sambal Matah",
    category: "makanan",
    price: 42000,
    desc: { id: "Ayam goreng renyah, sambal matah segar, dan telur onsen di atas nasi hangat.", en: "Crispy chicken, fresh sambal matah and an onsen egg over warm rice." },
    tags: ["pedas", "mengenyangkan"],
    allergens: ["telur", "gluten"],
    aliases: ["rice bowl", "ricebowl", "ayam sambal matah", "sambal matah", "nasi ayam"],
  },
  {
    id: "aglio-olio-jamur",
    name: "Spaghetti Aglio Olio Jamur",
    category: "makanan",
    price: 40000,
    desc: { id: "Spaghetti bawang putih, cabai kering, dan tiga jenis jamur. Tanpa bahan hewani.", en: "Spaghetti with garlic, dried chilli and three kinds of mushroom. No animal products." },
    tags: ["vegan", "pedas", "mengenyangkan"],
    allergens: ["gluten"],
    aliases: ["aglio olio", "spaghetti", "pasta", "spageti"],
  },
  {
    id: "chicken-katsu-sando",
    name: "Chicken Katsu Sando",
    category: "makanan",
    price: 40000,
    desc: { id: "Roti susu panggang, ayam katsu tebal, kol, dan saus tonkatsu.", en: "Toasted milk bread, a thick chicken cutlet, cabbage and tonkatsu sauce." },
    tags: ["mengenyangkan"],
    allergens: ["gluten", "telur", "susu"],
    aliases: ["katsu sando", "sando", "sandwich", "katsu"],
  },
  {
    id: "gado-gado-mangkok",
    name: "Gado-gado Mangkok",
    category: "makanan",
    price: 34000,
    desc: { id: "Sayur rebus, tahu, tempe, lontong, dan bumbu kacang yang diulek saat dipesan.", en: "Steamed vegetables, tofu, tempeh, rice cake and peanut sauce ground to order." },
    tags: ["vegan", "mengenyangkan"],
    allergens: ["kacang"],
    aliases: ["gado gado", "gado-gado", "gado"],
  },

  /* ---------- camilan ---------- */
  {
    id: "kentang-goreng-truffle",
    name: "Kentang Goreng Truffle",
    category: "camilan",
    price: 30000,
    desc: { id: "Kentang goreng dengan minyak truffle dan parmesan. Porsi untuk berdua.", en: "Fries with truffle oil and parmesan. A portion for two." },
    tags: ["vegetarian", "berbagi"],
    allergens: ["susu"],
    aliases: ["kentang goreng", "kentang", "french fries", "fries", "truffle fries"],
  },
  {
    id: "pisang-goreng-keju-aren",
    name: "Pisang Goreng Keju Aren",
    category: "camilan",
    price: 26000,
    desc: { id: "Pisang kepok goreng, keju parut, dan siraman gula aren.", en: "Fried kepok banana, grated cheese and a pour of palm sugar." },
    tags: ["manis", "vegetarian", "berbagi"],
    allergens: ["susu", "gluten"],
    aliases: ["pisang goreng", "pisgor", "banana fritter", "fried banana"],
  },
  {
    id: "cireng-rujak",
    name: "Cireng Rujak",
    category: "camilan",
    price: 22000,
    desc: { id: "Cireng khas Bandung, renyah di luar dan kenyal di dalam, dengan bumbu rujak pedas.", en: "A Bandung classic: tapioca fritters, crisp outside and chewy inside, with a spicy rujak dip." },
    tags: ["vegan", "pedas", "berbagi"],
    allergens: [],
    aliases: ["cireng"],
  },
  {
    id: "tahu-lada-garam",
    name: "Tahu Lada Garam",
    category: "camilan",
    price: 26000,
    desc: { id: "Tahu goreng tepung dengan bawang putih, cabai, dan lada.", en: "Crispy fried tofu tossed with garlic, chilli and pepper." },
    tags: ["vegan", "berbagi"],
    allergens: ["gluten"],
    aliases: ["tahu lada", "tahu goreng", "tahu crispy", "tofu", "salt and pepper tofu"],
  },

  /* ---------- pastry & dessert ---------- */
  {
    id: "croissant-butter",
    name: "Croissant Butter",
    category: "pastry",
    price: 24000,
    desc: { id: "Dipanggang setiap pagi. Renyah dan berlapis, biasanya habis sebelum jam 3 sore.", en: "Baked every morning. Crisp and layered, usually gone by 3 pm." },
    tags: ["vegetarian"],
    allergens: ["gluten", "susu", "telur"],
    aliases: ["croissant", "kroisan"],
  },
  {
    id: "pain-au-chocolat",
    name: "Pain au Chocolat",
    category: "pastry",
    price: 28000,
    desc: { id: "Adonan croissant dengan dua batang cokelat hitam di dalamnya.", en: "Croissant dough around two sticks of dark chocolate." },
    tags: ["manis", "vegetarian"],
    allergens: ["gluten", "susu", "telur"],
    aliases: ["croissant cokelat", "croissant coklat", "chocolate croissant"],
  },
  {
    id: "burnt-cheesecake",
    name: "Burnt Cheesecake",
    category: "pastry",
    price: 36000,
    desc: { id: "Basque cheesecake dengan bagian tengah yang lembut. Pasangan terbaik untuk kopi hitam.", en: "Basque cheesecake with a soft centre. The best partner for black coffee." },
    tags: ["signature", "manis", "vegetarian"],
    allergens: ["susu", "telur", "gluten"],
    aliases: ["cheesecake", "cheese cake", "basque"],
  },
  {
    id: "fudgy-brownie",
    name: "Fudgy Brownie",
    category: "pastry",
    price: 22000,
    desc: { id: "Brownies padat dengan cokelat hitam dan taburan garam laut.", en: "A dense dark-chocolate brownie with sea-salt flakes." },
    tags: ["manis", "vegetarian"],
    allergens: ["gluten", "susu", "telur"],
    aliases: ["brownie", "brownies"],
  },
  {
    id: "banana-bread",
    name: "Banana Bread",
    category: "pastry",
    price: 20000,
    desc: { id: "Roti pisang tanpa telur dan susu, dengan kenari panggang.", en: "Banana bread made without egg or dairy, with toasted walnuts." },
    tags: ["manis", "vegan"],
    allergens: ["gluten", "kacang"],
    aliases: ["roti pisang", "bolu pisang"],
  },
];

export function findItem(id: string): MenuItem | undefined {
  return menu.find((item) => item.id === id);
}

/** Finds an item by id, menu name or alias, the way a person (or a language model) would write it. */
export function resolveItem(text: string): MenuItem | undefined {
  const wanted = text.trim().toLowerCase().replace(/\s+/g, " ");
  if (!wanted) return undefined;
  const slug = wanted.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const exact =
    menu.find((item) => item.id === wanted || item.id === slug) ||
    menu.find((item) => item.name.toLowerCase() === wanted) ||
    menu.find((item) => (item.aliases ?? []).some((alias) => alias.toLowerCase() === wanted));
  if (exact) return exact;
  const partial = menu.filter((item) => item.name.toLowerCase().includes(wanted) || wanted.includes(item.name.toLowerCase()));
  return partial.length === 1 ? partial[0] : undefined;
}
