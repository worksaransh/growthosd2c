// The made-up shop the sample files describe. Names, prices and people are invented; nothing here is real data.

export type SampleProduct = { sku: string; title: string; price: number; cost: number; category: string; vendor: string };

export const SAMPLE_PRODUCTS: SampleProduct[] = [
  { sku: "PEN-GEL-BLU", title: "Gel Pen Blue (Pack of 10)", price: 150, cost: 62, category: "Writing", vendor: "Sample Stationers" },
  { sku: "PEN-BAL-BLK", title: "Ball Pen Black (Box of 50)", price: 199, cost: 88, category: "Writing", vendor: "Sample Stationers" },
  { sku: "PEN-MRK-4", title: "Permanent Marker Set of 4", price: 160, cost: 70, category: "Writing", vendor: "Sample Stationers" },
  { sku: "PEN-HLT-5", title: "Highlighter Set of 5", price: 175, cost: 76, category: "Writing", vendor: "Sample Stationers" },
  { sku: "PEN-SKT-24", title: "Sketch Pens 24 Colours", price: 280, cost: 118, category: "Art", vendor: "Sample Stationers" },
  { sku: "NB-A5-RUL", title: "Notebook A5 Ruled 200 Pages", price: 120, cost: 48, category: "Paper", vendor: "Sample Paperworks" },
  { sku: "NB-A4-SPR", title: "Spiral Notebook A4", price: 180, cost: 74, category: "Paper", vendor: "Sample Paperworks" },
  { sku: "NT-STK-6", title: "Sticky Notes Pack of 6", price: 99, cost: 38, category: "Paper", vendor: "Sample Paperworks" },
  { sku: "ACC-GEO-BOX", title: "Geometry Box", price: 220, cost: 96, category: "School", vendor: "Sample Stationers" },
  { sku: "ACC-STP-MED", title: "Stapler Medium with 1000 Pins", price: 240, cost: 105, category: "Office", vendor: "Sample Office Supplies" },
  { sku: "FLD-A4-5", title: "File Folder A4 (Pack of 5)", price: 210, cost: 92, category: "Office", vendor: "Sample Office Supplies" },
  { sku: "DSK-ORG-1", title: "Desk Organiser", price: 499, cost: 215, category: "Office", vendor: "Sample Office Supplies" },
];

export type SampleCity = { city: string; state: string; pincode: number };

export const SAMPLE_CITIES: { item: SampleCity; weight: number }[] = [
  { item: { city: "Mumbai", state: "Maharashtra", pincode: 400001 }, weight: 14 },
  { item: { city: "Delhi", state: "Delhi", pincode: 110001 }, weight: 13 },
  { item: { city: "Bengaluru", state: "Karnataka", pincode: 560001 }, weight: 12 },
  { item: { city: "Pune", state: "Maharashtra", pincode: 411001 }, weight: 9 },
  { item: { city: "Hyderabad", state: "Telangana", pincode: 500001 }, weight: 9 },
  { item: { city: "Chennai", state: "Tamil Nadu", pincode: 600001 }, weight: 8 },
  { item: { city: "Kolkata", state: "West Bengal", pincode: 700001 }, weight: 7 },
  { item: { city: "Ahmedabad", state: "Gujarat", pincode: 380001 }, weight: 7 },
  { item: { city: "Jaipur", state: "Rajasthan", pincode: 302001 }, weight: 6 },
  { item: { city: "Lucknow", state: "Uttar Pradesh", pincode: 226001 }, weight: 6 },
  { item: { city: "Patna", state: "Bihar", pincode: 800001 }, weight: 4 },
  { item: { city: "Guwahati", state: "Assam", pincode: 781001 }, weight: 3 },
];

export const FIRST_NAMES = ["Aarav", "Vivaan", "Aditya", "Ishaan", "Rohan", "Kabir", "Arjun", "Sai", "Anaya", "Diya", "Isha", "Kavya", "Meera", "Priya", "Riya", "Saanvi", "Tara", "Zoya", "Neha", "Pooja"];
export const LAST_NAMES = ["Sharma", "Verma", "Gupta", "Iyer", "Nair", "Reddy", "Patel", "Shah", "Mehta", "Singh", "Khan", "Das", "Bose", "Joshi", "Kulkarni", "Menon", "Pillai", "Rao", "Chopra", "Malhotra"];
