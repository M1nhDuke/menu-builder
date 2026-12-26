# Menu builder

Restaurants publish their menus as mobile pages that guests open by scanning QR codes on the tables.

## Who

**Organization**:
The account that owns restaurants, members and a plan. Every new user gets one.
_Avoid_: Account, workspace, tenant

**Owner**:
A member who controls the team, billing and restaurant settings as well as menus.
_Avoid_: Admin, manager

**Editor**:
A member who can change menu content and branding, but not the team, billing or restaurant settings.
_Avoid_: Staff, collaborator

**Platform admin**:
The person who runs the product itself, across all organizations.
_Avoid_: Admin on its own, superuser, owner

**Guest**:
Someone reading a public menu. Guests have no account.
_Avoid_: Diner, customer

## The menu

**Restaurant**:
A place with its own public menu, slug, currency and languages.
_Avoid_: Venue, location

**Menu**:
A named list a restaurant offers, such as Lunch or Drinks. A restaurant can have several.
_Avoid_: Card, carte

**Section**:
A heading inside a menu, such as Starters.
_Avoid_: Category, group

**Item**:
One thing a guest can order. The UI and the plan limits call it a dish.
_Avoid_: Product, entry

**Price variant**:
One labelled price of an item, such as Glass or Bottle.
_Avoid_: Size, option, modifier

**Sold out**:
An item guests can see but can't order now.
_Avoid_: Unavailable

**Hidden**:
An item guests don't see at all.
_Avoid_: Archived, disabled, draft

**Allergen**:
One of the 14 allergens EU law requires restaurants to declare.

**Dietary tag**:
A voluntary label such as vegan, gluten-free, spicy or halal. It is not an allergen statement.
_Avoid_: Allergen, diet

**Public menu**:
The page guests see for a restaurant.
_Avoid_: Site, storefront

**Slug**:
The restaurant's name in its public menu address. Owners can rename it.
_Avoid_: Short code, id

## Languages

**Content language**:
A language the owner writes menu content in.
_Avoid_: Locale on its own

**UI language**:
A language the product's own buttons and labels exist in.
_Avoid_: Locale on its own

**Default language**:
The content language a restaurant falls back to when a translation is missing.
_Avoid_: Primary language, main language

## QR codes and scans

**QR code**:
A printed code that opens one restaurant's menu through a permanent short link, optionally for one table and one menu.
_Avoid_: Link, short URL

**Short code**:
The permanent identifier inside a QR code. It never changes.
_Avoid_: Slug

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
A one-time, 30-day period of Pro an owner starts for an organization on Free, without payment details. It is used up once started; buying a subscription during it ends it.

**Trial reminder**:
The one email sent to an organization's owners a few days before its trial ends, unless it has upgraded by then.

**Subscription**:
How an organization pays for Pro or Business, monthly or yearly. It is in good standing while paid, and while a failed payment is being retried.
_Avoid_: Plan (the plan is what a subscription pays for), billing

**Failed payment**:
A renewal the payment provider could not charge. The organization keeps its plan while the provider retries for about two weeks; if every retry fails, the subscription ends and the organization falls to Free.
_Avoid_: Dunning (the provider's retry process), unpaid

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

**Organization deletion**:
An owner permanently erasing an organization: its subscription ends at once without a refund, and its restaurants, menus, QR codes, team and images are gone. Its printed QR codes then say the menu is no longer available.
_Avoid_: Account deletion, closing

**User deletion**:
A person permanently erasing their own user. Refused while they are the last owner of an organization that still has other members; an organization they are alone in is deleted with them.
_Avoid_: Account deletion

**Data export**:
One file an owner downloads holding everything their organization has entered, plus its daily scan totals.
_Avoid_: Backup, dump

**Suspension**:
A platform admin taking all of an organization's public menus offline at once for abuse; never a consequence of billing. It applies to the organization, not to one restaurant. Guests are told only that the menu is no longer available; owners keep full use of the dashboard.
_Avoid_: Ban, downgrade, deactivation

**Trial extension**:
A platform admin giving a trial a new end date, which can reopen one that has already ended. Only an organization that has started a trial can have it extended. A new trial reminder goes out before the new end.
_Avoid_: Trial reset, second trial

**Admin action**:
A change a platform admin makes to an organization (granting or ending a complimentary plan, extending a trial, suspending or lifting a suspension), recorded with who made it, when and why.
_Avoid_: Audit log entry, event

## Platform metrics

**Last activity**:
The most recent time any member of an organization used the dashboard.
_Avoid_: Last login, last seen

**Signup**:
A new user. Invitees count too, since every user is a signup whoever brought them.
_Avoid_: Registration, new organization

**Active organization**:
An organization with at least one scan in the last 30 days.
_Avoid_: Live organization, active user

**Paid conversion**:
An organization starting its first subscription. Subscribing again after canceling is not a new conversion.
_Avoid_: Upgrade, sale

**MRR**:
Monthly recurring revenue: what subscriptions in good standing bring in per month, before VAT, with yearly ones divided by twelve. Trials and complimentary plans add nothing.
_Avoid_: Revenue, sales
