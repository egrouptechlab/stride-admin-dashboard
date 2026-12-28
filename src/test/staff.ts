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
  { username: "john.doe", first: "John", last: "Doe", roles: ["BACKOFFICE_ADMIN"] },
  { username: "ian.mugo", first: "Ian", last: "Mugo", roles: ["BACKOFFICE_ADMIN"] },
  { username: "brian.otieno", first: "Brian", last: "Otieno", roles: ["BACKOFFICE_CBO"] },
  { username: "achieng.odera", first: "Achieng", last: "Odera", roles: ["BACKOFFICE_CBO"] },
  { username: "kevin.mutua", first: "Kevin", last: "Mutua", roles: ["BACKOFFICE_CBO"] },
  { username: "faith.njeri", first: "Faith", last: "Njeri", roles: ["BACKOFFICE_COO"] },
  { username: "daniel.kiprop", first: "Daniel", last: "Kiprop", roles: ["BACKOFFICE_COO"] },
  { username: "mercy.wambui", first: "Mercy", last: "Wambui", roles: ["BACKOFFICE_COO"] },
  { username: "joseph.mwangi", first: "Joseph", last: "Mwangi", roles: ["BACKOFFICE_FINANCE"] },
  { username: "lucy.chebet", first: "Lucy", last: "Chebet", roles: ["BACKOFFICE_FINANCE"] },
  { username: "peter.omondi", first: "Peter", last: "Omondi", roles: ["BACKOFFICE_FINANCE"] },
  { username: "grace.akinyi", first: "Grace", last: "Akinyi", roles: ["BACKOFFICE_FINANCE"] },
  { username: "samuel.kariuki", first: "Samuel", last: "Kariuki", roles: ["BACKOFFICE_CEO"] },
  { username: "nancy.atieno", first: "Nancy", last: "Atieno", roles: ["BACKOFFICE_COO", "BACKOFFICE_FINANCE"] },
  { username: "tom.ochieng", first: "Tom", last: "Ochieng", roles: ["BACKOFFICE_COO"] },
  { username: "rose.nyambura", first: "Rose", last: "Nyambura", roles: ["BACKOFFICE_FINANCE"] },
  { username: "alex.kimani", first: "Alex", last: "Kimani", roles: ["BACKOFFICE_CBO"] },
  { username: "peter.kamau", first: "Peter", last: "Kamau", roles: ["BACKOFFICE_PAYOUT"] },
  { username: "grace.wambui", first: "Grace", last: "Wambui", roles: ["BACKOFFICE_COLLECTIONS"] },
  { username: "david.ouma", first: "David", last: "Ouma", roles: ["BACKOFFICE_ONBOARDING"] },
  // Every staff permission. Maker-checker still holds: it cannot approve work it made itself.
  { username: "super.admin", first: "Super", last: "Admin", roles: ["BACKOFFICE_SUPER_ADMIN"] },
];
