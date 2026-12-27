package com.bagomarket.app;

public final class MicrophoneGateTest {
    public static void main(String[] args) {
        String origin = "https://bagomarket.shop/";
        String page = "https://bagomarket.shop/messages?shop=test";
        MicrophoneGate<Object> gate = new MicrophoneGate<>();
        Object first = new Object();
        Object second = new Object();
        for (String other : new String[] {
            null, "not a URL", "file:///index.html", "http://bagomarket.shop",
            "https://bagomarket.shop.evil.invalid", "https://bagomarket.shop@other.invalid",
            "https://other.invalid@bagomarket.shop", "https://bagomarket.shop:444"
        }) {
            assert !gate.begin(first, other, page, 1);
            assert !gate.begin(first, origin, other, 1);
        }
        assert !gate.begin(first, origin, page, 2);
        assert gate.begin(first, origin, page, 1);
        assert !gate.begin(second, origin, page, 1);
        gate.cancel(second);
        assert gate.finish() == first;
        assert gate.finish() == null;
        assert gate.begin(first, "https://bagomarket.shop:443", page, 1);
        gate.cancel(first);
        assert !gate.begin(second, origin, page, 1);
        assert gate.finish() == null;
        assert gate.begin(second, origin, page, 1);
        assert gate.cancelPending() == second;
        assert gate.finish() == null;
        System.out.println("PASS microphone origin, scope, overlapping requests and cancellation");
    }
}
