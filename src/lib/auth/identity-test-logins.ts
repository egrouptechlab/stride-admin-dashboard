/**
 * The accounts identity-service's `database/seed.sql` creates (local and test databases only;
 * every one shares a known password). Listed on the sign-in page when `testLoginsAllowed`.
 */
export interface TestLogin {
  username: string;
  name: string;
  /** What the account is: a role code for staff, "Merchant · ROLE" for merchant users. */
  role: string;
  note?: string;
}
export interface TestLoginGroup {
  title: string;
  hint?: string;
  logins: readonly TestLogin[];
}
export interface TestLogins {
  password: string;
  /** The fixed sign-in code identity accepts where `stride.auth.fixed-code` is set. */
  code: string;
  groups: readonly TestLoginGroup[];
}

export const IDENTITY_TEST_LOGINS: TestLogins = {
  password: "Stride#Local2026",
  code: "123456",
  groups: [
    {
      title: "Back office",
      logins: [
        {
          username: "super.admin",
          name: "Amina Otieno",
          role: "PSP_SUPER_ADMIN",
          note: "Everything",
        },
        {
          username: "super.admin2",
          name: "Brian Mutua",
          role: "PSP_SUPER_ADMIN",
          note: "A second admin, for maker-checker",
        },
        {
          username: "ceo",
          name: "Grace Wambui",
          role: "PSP_CEO",
          note: "Sees everything, changes nothing",
        },
        { username: "coo", name: "Daniel Kiprono", role: "PSP_COO", note: "Daily operations" },
        {
          username: "cbo",
          name: "Faith Achieng",
          role: "PSP_CBO",
          note: "Merchants and KYB approval",
        },
        {
          username: "finance",
          name: "Peter Njoroge",
          role: "PSP_FINANCE",
          note: "Payout and refund approval",
        },
        {
          username: "admin",
          name: "Mercy Chebet",
          role: "PSP_ADMIN",
          note: "Users, roles and audit log",
        },
        { username: "payouts", name: "Kevin Omondi", role: "PSP_PAYOUT", note: "Prepares payouts" },
        {
          username: "collections",
          name: "Ruth Nyambura",
          role: "PSP_COLLECTIONS",
          note: "Suspense and webhooks",
        },
        {
          username: "onboarding",
          name: "James Mwangi",
          role: "PSP_ONBOARDING",
          note: "Captures merchants, can't approve",
        },
      ],
    },
    {
      title: "Merchant users",
      hint: "The merchant portal isn't open in identity mode yet, so these can't sign in here.",
      logins: [
        { username: "buysimu.admin", name: "Esther Kariuki", role: "Buysimu · MERCHANT_ADMIN" },
        { username: "buysimu.maker", name: "John Maina", role: "Buysimu · MERCHANT_MAKER" },
        { username: "buysimu.checker", name: "Irene Wairimu", role: "Buysimu · MERCHANT_CHECKER" },
        { username: "buysimu.viewer", name: "Victor Odhiambo", role: "Buysimu · MERCHANT_VIEWER" },
        { username: "test1.admin", name: "Samuel Kibet", role: "Test1 · MERCHANT_ADMIN" },
        { username: "test2.admin", name: "Joseph Okello", role: "Test2 · MERCHANT_ADMIN" },
        { username: "test5.admin", name: "Ann Jepkosgei", role: "Test5 · MERCHANT_ADMIN" },
      ],
    },
  ],
};
