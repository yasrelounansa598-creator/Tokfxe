# Cloudinary signed uploads

Tok Fxe now requests an authenticated upload signature from the backend. The API
secret must remain in `backend/.env`; it must never be added to a `VITE_*`
variable or shipped to the browser.

## Required backend settings

Set these values in `backend/.env`:

```dotenv
CLOUDINARY_CLOUD_NAME=your_cloud_name
CLOUDINARY_API_KEY=your_api_key
CLOUDINARY_API_SECRET=your_api_secret
CLOUDINARY_UPLOAD_PRESET_VIDEO=tokfxe-videos-signed
CLOUDINARY_UPLOAD_PRESET_IMAGE=tokfxe-images-signed
CLOUDINARY_UPLOAD_PRESET_AUDIO=tokfxe-audio-signed
```

Create three **signed** upload presets in the Cloudinary console before enabling
uploads. The names above are examples; use the exact names you create.

Recommended preset restrictions:

| Preset | Allowed formats | Maximum file size |
| --- | --- | ---: |
| Video | mp4, webm, mov | 100 MB |
| Image | jpg, jpeg, png, webp, gif | 10 MB |
| Audio | mp3, m4a, wav, ogg, webm | 20 MB |

Configure each preset's signing mode as **Signed**, and apply the format and
size restrictions in the preset itself. Client-side MIME and size checks improve
user feedback but are not a substitute for Cloudinary-side restrictions.

The backend signs the preset name, destination folder, public ID, and timestamp using SHA-256.
The destination folder is derived from the authenticated Firebase UID; clients
cannot choose another user's folder. Signature responses are marked
`Cache-Control: no-store` and are rate limited.

If the backend credentials or the matching signed preset are missing, the
signature endpoint returns `503 MEDIA_UPLOAD_NOT_CONFIGURED`; it does not fall
back to the old unsigned preset.

## Verification

After configuring the three presets, test one allowed and one disallowed file
for each media category with two different authenticated accounts. Confirm that
the files are stored under each account's own `tokfxe/{category}/{uid}` folder.
