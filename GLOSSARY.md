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
