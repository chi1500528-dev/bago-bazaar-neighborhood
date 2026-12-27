package com.bagomarket.app;

public final class CaptureGateTest {
    private static final String[] AUDIO = {"android.webkit.resource.AUDIO_CAPTURE"};
    private static final String[] VIDEO = {"android.webkit.resource.VIDEO_CAPTURE"};
    private static final String ORIGIN = "https://bagomarket.shop/";
    private static final String PAGE = "https://bagomarket.shop/merchant?tab=products";

    public static void main(String[] args) {
        test(VIDEO, CaptureGate.Kind.CAMERA);
        test(AUDIO, CaptureGate.Kind.MICROPHONE);
        System.out.println("PASS camera and microphone trust, scope, grant, denial, cancellation and background");
    }

    private static void test(String[] resource, CaptureGate.Kind expected) {
        CaptureGate<Object> gate = new CaptureGate<>();
        Object first = new Object(), second = new Object();
        for (String other : new String[] {
            null, "not a URL", "file:///index.html", "http://bagomarket.shop",
            "https://bagomarket.shop.evil.invalid", "https://bagomarket.shop@other.invalid",
            "https://other.invalid@bagomarket.shop", "https://bagomarket.shop:444", "https://localhost"
        }) {
            assert gate.begin(first, other, PAGE, resource) == null;
            assert gate.begin(first, ORIGIN, other, resource) == null;
        }
        assert gate.begin(first, ORIGIN, PAGE, new String[]{VIDEO[0], AUDIO[0]}) == null;
        assert gate.begin(first, ORIGIN, PAGE, new String[]{"unknown"}) == null;
        assert gate.begin(first, ORIGIN, PAGE, new String[0]) == null;
        int[] delivered = {0};
        assert gate.begin(first, "https://bagomarket.shop:443", PAGE, resource) == expected;
        assert gate.begin(second, ORIGIN, PAGE, resource == AUDIO ? VIDEO : AUDIO) == null;
        gate.cancel(second);
        gate.finish(true, PAGE, (request, kind) -> {
            assert request == first && kind == expected;
            delivered[0]++;
        });
        for (String page : new String[]{PAGE, null, "https://other.invalid"}) {
            assert gate.begin(first, ORIGIN, PAGE, resource) == expected;
            gate.finish(!PAGE.equals(page), page, (request, kind) -> {
                assert request == first && kind == null;
                delivered[0]++;
            });
        }
        assert delivered[0] == 4;
        assert gate.begin(first, ORIGIN, PAGE, resource) == expected;
        gate.cancel(first);
        assert gate.begin(second, ORIGIN, PAGE, resource) == null;
        gate.finish(true, PAGE, (request, kind) -> { throw new AssertionError("Late grant"); });
        assert gate.begin(second, ORIGIN, PAGE, resource) == expected;
        assert gate.cancelPending() == second;
        gate.finish(true, PAGE, (request, kind) -> { throw new AssertionError("Background grant"); });
        assert gate.begin(first, ORIGIN, PAGE, resource) == expected;
    }
}
