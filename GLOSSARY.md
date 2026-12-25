# Menu builder

Restaurants enter their menu once and guests read it on their phone by scanning a printed QR code.

## Language

### Who

**Organization**:
The account that owns restaurants, members and a plan. Every new user gets one.
_Avoid_: Account, workspace, tenant, team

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
_Avoid_: Diner, customer, visitor (a visitor is someone on the marketing site)

### The menu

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
One thing a guest can order. "Dish" is the word for it in UI copy only.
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
_Avoid_: Using it for dietary tags

**Dietary tag**:
A voluntary label such as vegan, gluten-free, spicy or halal. It is not an allergen statement.
_Avoid_: Allergen, diet, badge

### Languages

**Content language**:
A language the owner writes menu content in.
_Avoid_: Locale on its own

**UI language**:
A language the product's own buttons and labels exist in.
_Avoid_: Locale on its own

**Default language**:
The content language a restaurant falls back to when a translation is missing.
_Avoid_: Primary language, main language

### Reaching the menu

**Public menu**:
The page guests see for a restaurant.
_Avoid_: Site, storefront

**Slug**:
The restaurant's name in its public menu address. Owners can rename it.
_Avoid_: Short code, id

**QR code**:
A printed code belonging to a restaurant that always leads to its current public menu.
_Avoid_: Link, tag

**Short code**:
The permanent identifier inside a QR code. It never changes.
_Avoid_: Slug

**Table label**:
Optional text on a QR code saying where it is placed, such as "Table 4".
_Avoid_: Table number, zone

**Scan**:
One guest opening a menu through one QR code on one day. Repeats the same day don't count again.
_Avoid_: View, visit, hit

### Plans

**Plan**:
What an organization has subscribed to: Free, Pro or Business.
_Avoid_: Tier, package

**Effective plan**:
The plan whose limits apply right now, after counting trial, comp grant and payment status.
_Avoid_: Current plan

**Trial**:
Thirty days of Pro without a card, once per organization.
_Avoid_: Demo, freemium

**Comp grant**:
A paid plan given for free by a platform admin.
_Avoid_: Discount, coupon

**Over limit**:
Having more than the effective plan allows, usually after a downgrade.
_Avoid_: Blocked, expired, suspended

**Suspension**:
A platform admin taking an organization's public menus offline for abuse.
_Avoid_: Ban, downgrade, deactivation
