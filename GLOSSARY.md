# Menu builder

Restaurants publish their menus as mobile pages that guests open by scanning QR codes on the tables.

## QR codes and scans

**QR code**:
A printed code that opens one restaurant's menu through a permanent short link, optionally for one table and one menu.
_Avoid_: Link, short URL

**Table**:
The free-text name printed on a QR code ("Table 4", "Terrasse"), used to group scans. A QR code without one belongs to "No table".
_Avoid_: Seat, location

**Scan**:
One visitor opening one QR code on one restaurant day; repeat scans of the same code by the same visitor that day count once. Opening the menu any other way is not a scan.
_Avoid_: Hit, view, visit

**Visitor**:
An anonymous guest, recognised only within a single day and never across days; no cookies, accounts or stored addresses.
_Avoid_: User, customer, session

**Restaurant day**:
A calendar day in the restaurant's own time zone, the unit scans are counted in.
_Avoid_: Date, UTC day

**Scan language**:
The menu language a scan was attributed to: the guest's browser preference matched against the restaurant's enabled languages at the moment of scanning.

**Analytics history**:
How far back an owner can see scan totals; set by the organization's plan.
_Avoid_: Retention (that is the storage rule, not what the owner sees)

## Plans

**Plan**:
One of Free, Pro or Business: a fixed set of limits an organization works within. Prices live with the payment provider; limits do not.
_Avoid_: Tier, package, subscription (a subscription is how a plan is paid for)

**Effective plan**:
The plan an organization has right now, taking a complimentary plan, a paid subscription in good standing and a trial into account, in that order; Free when none applies.
_Avoid_: Current plan, active plan

**Trial**:
A one-time, 30-day period of Pro an owner starts for an organization on Free, without payment details. It is used up once started, even if the organization upgrades during it.

**Trial reminder**:
The one email sent to an organization's owners a few days before its trial ends, unless it has upgraded by then.

**Complimentary plan**:
A plan granted by a platform admin that overrides everything else while it lasts: until its end date, or indefinitely if it has none.
_Avoid_: Comp, gift, free upgrade

**Limit**:
The most of one thing (restaurants, menus per restaurant, dishes per restaurant, languages, seats) or the availability of one feature (dish photos, badge removal, analytics history) a plan allows.
_Avoid_: Quota, entitlement, cap

**Over limit**:
An organization that already has more of something than its effective plan allows, usually after a downgrade. It can keep everything and keep editing, but cannot add more of that thing; guests still see every restaurant and menu.

**Seat**:
A place in an organization's team: each member and each pending invitation takes one.
_Avoid_: User, license

**Badge**:
The "Powered by Menu QR Builder" mark shown on public menus of organizations whose plan does not remove it.
