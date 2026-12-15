# Big 40 selfie wall
Guests scan a QR code: take and sign a selfie for the live mosaic, or share many photos for the slideshow.

- `index.html` guest page. `?selfie` opens the camera, `?share` opens photo sharing.
- `wall.html` mosaic screen, `slideshow.html` slideshow screen (press F for full screen, → to skip a slide).
- `admin.html` host controls for both screens.
- Backend: Supabase. Run `supabase/setup.sql`, then `supabase/002_slideshow.sql` , `003_admins.sql` and `004_auto_finale.sql`, then fill in `js/config.js` (public key only).
- Add `?demo` to any page to try it without a backend.
