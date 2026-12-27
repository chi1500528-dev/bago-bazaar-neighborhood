# Isolated capture review

The original isolated Supabase and Android jobs passed at `f4e945e` in [run 52104354198](https://github.com/chi1500528-dev/bago-bazaar-neighborhood/actions/runs/52104354198). Reuse the Auth, PostgREST, media, authorization and rollback evidence for these device-only changes.

## Build boundary

The workflow runs on `ci/bago-messaging-review`. Branch creation runs both jobs. Subsequent pushes run only the capture job. Before any separately approved push, confirm the remote branch exists at the previously reviewed SHA and review the new diff. Stop if the branch is missing or has changed. Never force-push.

The capture job uses a standard hosted Ubuntu runner and read-only contents permission. It tests the production Java gate, bundles the POS and Products reader with local ZXing and generates the Capacitor shell. Only the generated copy of the gate is changed to accept HTTPS localhost. The debug application ID is `com.bagomarket.app.capture.review`. No Internet permission, external site, credentials, message sending or release signing. The original app and previous microphone test package can stay installed.

The job checks the actual packaged manifest, local origin and bundled files, then prints the APK SHA-256 and uploads the debug APK for one day. Any signed-in repository reader can download it. A fresh runner uses a new debug key. When switching builds, remove only the old **Bago Capture Review** test package if signatures differ.

## Physical device checklist

1. Verify the extracted APK hash, install it and open in airplane mode. Neither permission should be requested on launch.
2. Run Self-check. Expect Code 128 `2001234567` without camera access. Tap Scan barcode and deny access. Retry and allow only the camera. Scan a printed Code 128 or EAN label and compare the exact digits, including leading zeros. Verify the camera stops on success, cancel and background. Returning must not restart capture.
3. Tap Record. Deny and retry, then allow only the microphone. Record a short sound, stop, play it and discard it. Repeat with the five-second automatic stop. Leave the app mid-recording and verify it releases the microphone.
4. Test cancelling each Android permission prompt and backgrounding during the prompt. The old request must not resume when the app returns. If Android suppresses repeat prompts, review permissions in the test app’s system settings.
5. Open the photo picker, cancel, then choose a synthetic test image. Confirm the selection is acknowledged and released locally. No file contents or recordings need to be shared.

This diagnostic app tests capture hardware, the native gate, the shared decoder and Capacitor picker. It does not test the hosted origin, shop lookup, actual checkout or message delivery.
