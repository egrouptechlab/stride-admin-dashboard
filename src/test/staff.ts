/**
 * The demo staff accounts tests sign in as, same usernames and roles mock-api used to seed so
 * existing tests needed no renaming. id is 1-based position in this list, matching DEMO_STAFF's
 * old id order.
 */
export interface StaffSeed {
  username: string;
  first: string;
  last: string;
  roles: string[];
}

export const DEMO_STAFF: readonly StaffSeed[] = [
  { username: "john.doe", first: "John", last: "Doe", roles: ["PSP_ADMIN"] },
  { username: "ian.mugo", first: "Ian", last: "Mugo", roles: ["PSP_ADMIN"] },
  { username: "brian.otieno", first: "Brian", last: "Otieno", roles: ["PSP_CBO"] },
  { username: "achieng.odera", first: "Achieng", last: "Odera", roles: ["PSP_CBO"] },
  { username: "kevin.mutua", first: "Kevin", last: "Mutua", roles: ["PSP_CBO"] },
  { username: "faith.njeri", first: "Faith", last: "Njeri", roles: ["PSP_COO"] },
  { username: "daniel.kiprop", first: "Daniel", last: "Kiprop", roles: ["PSP_COO"] },
  { username: "mercy.wambui", first: "Mercy", last: "Wambui", roles: ["PSP_COO"] },
  { username: "joseph.mwangi", first: "Joseph", last: "Mwangi", roles: ["PSP_FINANCE"] },
  { username: "lucy.chebet", first: "Lucy", last: "Chebet", roles: ["PSP_FINANCE"] },
  { username: "peter.omondi", first: "Peter", last: "Omondi", roles: ["PSP_FINANCE"] },
  { username: "grace.akinyi", first: "Grace", last: "Akinyi", roles: ["PSP_FINANCE"] },
  { username: "samuel.kariuki", first: "Samuel", last: "Kariuki", roles: ["PSP_CEO"] },
  { username: "nancy.atieno", first: "Nancy", last: "Atieno", roles: ["PSP_COO", "PSP_FINANCE"] },
  { username: "tom.ochieng", first: "Tom", last: "Ochieng", roles: ["PSP_COO"] },
  { username: "rose.nyambura", first: "Rose", last: "Nyambura", roles: ["PSP_FINANCE"] },
  { username: "alex.kimani", first: "Alex", last: "Kimani", roles: ["PSP_CBO"] },
  { username: "peter.kamau", first: "Peter", last: "Kamau", roles: ["PSP_PAYOUT"] },
  { username: "grace.wambui", first: "Grace", last: "Wambui", roles: ["PSP_COLLECTIONS"] },
  { username: "david.ouma", first: "David", last: "Ouma", roles: ["PSP_ONBOARDING"] },
  // Every staff permission. Maker-checker still holds: it cannot approve work it made itself.
  { username: "super.admin", first: "Super", last: "Admin", roles: ["PSP_SUPER_ADMIN"] },
];
