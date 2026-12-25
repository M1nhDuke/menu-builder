# QR codes encode a permanent short link

A printed QR code can't be changed, but owners can rename the slug in their menu address. So a QR code encodes `/q/{shortCode}`, which never changes and redirects to the current menu, instead of `/m/{slug}` directly. We accept one extra redirect per scan; in return nothing is ever reprinted, custom domains can come later, and the redirect is the natural place to count scans.

## Considered Options

- **Encode `/m/{slug}`**: simpler, but the first rename breaks every printed code.
- **Keep redirects from old slugs**: slugs are globally unique, so a freed slug could be claimed by another restaurant and old codes would open the wrong menu.
