# User guide: roles and access

How to give staff access in the CREAW portal, and who is allowed to do it.

## How access works

- A **permission** allows one action, for example "Read users" (`USER_READ`).
- A **role** is a named set of permissions, for example "Pillar Lead".
- A **staff member** gets permissions only through the roles assigned to them. Each assignment is either **System-wide** (all pillars) or limited to **one pillar**.
- Changes take effect immediately. The staff member may need to refresh the page to see them.

## Give someone a role

1. Open the user menu (top right), then choose **Users & roles**.
2. Find the staff member, open the row's actions (**⋯**), and choose **Grant role**.
3. Pick the **Role** and the **Scope**: **System-wide**, or a single pillar.
4. Select **Grant role**.

To take a role away, open **Grant role** for the same person and select **Revoke** next to it. Revoking switches the role off without erasing it, so you can grant it again later.

## Change what a role can do

1. Open **Roles & permissions** (Administration).
2. On the **Roles** tab, pick a role and tick or untick its permissions. To change many roles at once, use the **Matrix overview** tab.
3. Ticks are only drafts until you select **Review & save** in the bar at the bottom, check the list, and select **Save changes**. **Discard** throws the drafts away.

A change applies to **everyone who holds that role**.

## Who can do what

| To… | You need | Notes |
| --- | --- | --- |
| See staff, their roles and the permission matrix | Read users (`USER_READ`) | |
| Add staff, create roles and permissions, grant a role or permission | Create users (`USER_WRITE`) | |
| Revoke a role or untick a permission | Update users (`USER_UPDATE`) | |
| Restore a role or permission that was deleted | Delete users (`USER_DELETE`) | |
| Change the permissions of a **built-in** role (marked with a padlock) | The **System Super Administrator** role, assigned System-wide | Everyone else sees these roles read-only |

The portal shows these controls to anyone with Create users (`USER_WRITE`). If you lack one of the other permissions, the change is refused when you save and the screen shows the reason.

The permissions above count only when your role holds them **System-wide**. A role assigned for a single pillar doesn't let you manage access.

## What no one can do

These are blocked for everyone, including the System Super Administrator:

- **Give access you don't have yourself.** You can grant only roles and permissions you hold System-wide.
- **Revoke your own role** or **deactivate your own account.**
- **Leave nobody able to manage access.** The last way to manage users and roles can't be removed.
- **Change the System Super Administrator role**, or give or remove it. It's set up only when the system is first installed.

In the portal, the **System Administrator** role is also read-only for now, even for the System Super Administrator.

## If something goes wrong

| Message or problem | What it means |
| --- | --- |
| "You do not have permission to do this." | You're missing one of the permissions in the tables above. Ask a System Super Administrator. |
| "This role already has this permission…" | The permission exists but is switched off. Tick it again rather than creating a new one. |
| "Choose an active user." | The staff member's account is inactive or only invited. Reactivate it first. |
| The role is greyed out with a padlock | It's a built-in role; only a System Super Administrator can change it. |
