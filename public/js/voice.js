/**
 * Voice — Realms of Etheryn
 * Party voice chat: one WebRTC audio connection to every other party member
 * who joined voice. Socket.IO only relays the offers, answers and ICE
 * candidates (voice:signal), as in the Lab 3 Jmeet call: the newcomer sends
 * the offers, and candidates that arrive early wait in a queue.
 */

const VoiceStatus = Object.freeze({
    OFF:        'off',
    REQUESTING: 'requesting',
    CONNECTED:  'connected',
    DENIED:     'denied',
});

/** (state, event) → next state. Events: join, granted, denied, leave. */
function voiceTransition(state, event) {
    switch (state.status) {
        case VoiceStatus.OFF:
        case VoiceStatus.DENIED:
            if (event.type === 'join') return { status: VoiceStatus.REQUESTING };
            break;
        case VoiceStatus.REQUESTING:
            if (event.type === 'granted') return { status: VoiceStatus.CONNECTED, muted: false };
            if (event.type === 'denied')  return { status: VoiceStatus.DENIED, message: event.message };
            if (event.type === 'leave')   return { status: VoiceStatus.OFF };
            break;
        case VoiceStatus.CONNECTED:
            if (event.type === 'mute')  return { ...state, muted: !state.muted };
            if (event.type === 'leave') return { status: VoiceStatus.OFF };
            break;
    }
    return state;
}

/** RMS level above which a voice counts as speaking (0–1 scale). */
const SPEAKING_LEVEL = 0.04;

function isSpeaking(samples) {
    let sum = 0;
    for (const v of samples) {
        const centred = (v - 128) / 128;
        sum += centred * centred;
    }
    return Math.sqrt(sum / samples.length) > SPEAKING_LEVEL;
}

class VoiceChat {
    /**
     * @param {object} net    { join, leave, signal(targetId, data), mute(muted) }
     * @param {Function} onChange   (state) => void, after every transition
     * @param {Function} onSpeaking (Set of speaking ids, 'self' for you) => void
     */
    constructor(net, onChange, onSpeaking) {
        this.net = net;
        this.onChange = onChange;
        this.onSpeaking = onSpeaking;
        this.state = { status: VoiceStatus.OFF };
        this.peers = new Map();   // playerId → { pc, queue, audio, analyser }
        this.stream = null;
        this.audioCtx = null;
        this._meter = null;
    }

    _set(event) {
        this.state = voiceTransition(this.state, event);
        this.onChange(this.state);
    }

    async join() {
        if (this.state.status !== VoiceStatus.OFF && this.state.status !== VoiceStatus.DENIED) return;
        this._set({ type: 'join' });
        try {
            this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
        } catch (err) {
            const message = err?.name === 'NotAllowedError'
                ? 'Microphone blocked. Allow it in the browser and try again.'
                : "Couldn't open a microphone. Check that one is plugged in.";
            this._set({ type: 'denied', message });
            return;
        }
        if (this.state.status !== VoiceStatus.REQUESTING) { this._stopStream(); return; }
        this.audioCtx = new AudioContext();
        this.selfAnalyser = this._analyse(this.stream);
        this._meter = setInterval(() => this._measure(), 200);
        this._set({ type: 'granted' });
        this.net.join();
    }

    leave() {
        if (this.state.status === VoiceStatus.OFF) return;
        if (this.state.status === VoiceStatus.CONNECTED) this.net.leave();
        for (const id of [...this.peers.keys()]) this.removePeer(id);
        clearInterval(this._meter);
        this._stopStream();
        this.audioCtx?.close();
        this.audioCtx = null;
        this._set({ type: 'leave' });
        this.onSpeaking(new Set());
    }

    toggleMute() {
        if (this.state.status !== VoiceStatus.CONNECTED) return;
        this._set({ type: 'mute' });
        this.stream.getAudioTracks().forEach(t => { t.enabled = !this.state.muted; });
        this.net.mute(this.state.muted);
    }

    /** Server: these members were already talking, so we call each of them. */
    async callPeers(ids) {
        for (const id of ids) {
            const peer = this._peer(id);
            const offer = await peer.pc.createOffer();
            await peer.pc.setLocalDescription(offer);
            this.net.signal(id, { type: 'offer', sdp: peer.pc.localDescription.sdp });
        }
    }

    async handleSignal(fromId, data) {
        if (this.state.status !== VoiceStatus.CONNECTED || !data) return;
        const peer = this.peers.get(fromId) ?? (data.type === 'offer' ? this._peer(fromId) : null);
        if (!peer) return;
        try {
            if (data.type === 'offer' || data.type === 'answer') {
                await peer.pc.setRemoteDescription({ type: data.type, sdp: data.sdp });
                for (const c of peer.queue.splice(0)) await peer.pc.addIceCandidate(c);
                if (data.type === 'offer') {
                    await peer.pc.setLocalDescription(await peer.pc.createAnswer());
                    this.net.signal(fromId, { type: 'answer', sdp: peer.pc.localDescription.sdp });
                }
            } else if (data.type === 'candidate') {
                if (peer.pc.remoteDescription) await peer.pc.addIceCandidate(data.candidate);
                else peer.queue.push(data.candidate);
            }
        } catch (err) {
            console.warn('[Voice] signal from', fromId, 'failed:', err);
        }
    }

    removePeer(id) {
        const peer = this.peers.get(id);
        if (!peer) return;
        peer.pc.close();
        peer.audio.srcObject = null;
        peer.audio.remove();
        this.peers.delete(id);
    }

    _peer(id) {
        this.removePeer(id);
        const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
        const audio = document.createElement('audio');
        audio.autoplay = true;
        document.body.appendChild(audio);
        const peer = { pc, queue: [], audio, analyser: null };
        this.stream.getTracks().forEach(t => pc.addTrack(t, this.stream));
        pc.onicecandidate = e => { if (e.candidate) this.net.signal(id, { type: 'candidate', candidate: e.candidate.toJSON() }); };
        pc.ontrack = e => {
            audio.srcObject = e.streams[0];
            peer.analyser = this._analyse(e.streams[0]);
        };
        pc.onconnectionstatechange = () => {
            if (pc.connectionState === 'failed' || pc.connectionState === 'closed') this.removePeer(id);
        };
        this.peers.set(id, peer);
        return peer;
    }

    _analyse(stream) {
        const analyser = this.audioCtx.createAnalyser();
        analyser.fftSize = 512;
        this.audioCtx.createMediaStreamSource(stream).connect(analyser);
        return analyser;
    }

    _measure() {
        const speaking = new Set();
        const buf = new Uint8Array(512);
        const check = (id, analyser) => {
            if (!analyser) return;
            analyser.getByteTimeDomainData(buf);
            if (isSpeaking(buf)) speaking.add(id);
        };
        if (!this.state.muted) check('self', this.selfAnalyser);
        for (const [id, peer] of this.peers) check(id, peer.analyser);
        this.onSpeaking(speaking);
    }

    _stopStream() {
        this.stream?.getTracks().forEach(t => t.stop());
        this.stream = null;
    }
}

if (typeof window !== 'undefined') window.VoiceChat = VoiceChat;
if (typeof module !== 'undefined') module.exports = { VoiceStatus, voiceTransition, isSpeaking };
