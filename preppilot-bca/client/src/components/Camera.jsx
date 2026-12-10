import { useEffect, useRef, useState } from "react";
import { loadFaceModel, analyzeFrame } from "../faceAnalysis";

// Shows the webcam and checks the face 10 times every second.
// "stats" is a useRef from Interview page where all counters are saved.
export default function Camera({ stats }) {
  const videoRef = useRef(null);
  const [status, setStatus] = useState("Starting camera...");
  const [live, setLive] = useState(null);

  useEffect(() => {
    let stream = null;
    let model = null;
    let timer = null;
    let stopped = false;

    const start = async () => {
      // 1. open camera
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 480 } });
      } catch (err) {
        setStatus("Camera permission denied. Confidence will not be checked.");
        return;
      }
      if (stopped) return stream.getTracks().forEach((t) => t.stop());
      videoRef.current.srcObject = stream;
      await videoRef.current.play();

      // 2. load face model
      setStatus("Loading face analysis...");
      try {
        model = await loadFaceModel();
      } catch (err) {
        setStatus("Face analysis could not load. Confidence will not be checked.");
        return;
      }
      if (stopped) return model.close();

      // 3. check face every 100 ms
      setStatus("");
      stats.current.startTime = Date.now();
      timer = setInterval(() => {
        const video = videoRef.current;
        if (!video || video.readyState < 2) return;
        const result = model.detectForVideo(video, performance.now());
        setLive(analyzeFrame(result, stats.current));
      }, 100);
    };

    start();

    // stop camera when interview page is closed
    return () => {
      stopped = true;
      clearInterval(timer);
      if (stream) stream.getTracks().forEach((t) => t.stop());
      if (model) model.close();
    };
  }, []);

  const s = stats.current;
  const eyeContact = s && s.eyeFrames > 0 ? Math.round((s.eyeContactFrames / s.eyeFrames) * 100) : 0;

  return (
    <div className="camera">
      <video ref={videoRef} muted playsInline></video>
      {status && <p className="muted">{status}</p>}
      {live && (
        <div className="camera-status">
          {!live.face ? (
            <p className="warn">⚠ Face not visible. Sit in front of the camera.</p>
          ) : live.looking ? (
            <p className="good">✓ Good eye contact</p>
          ) : (
            <p className="warn">⚠ Looking away. Look at the camera.</p>
          )}
          <p className="muted">Eye contact so far: {eyeContact}%</p>
        </div>
      )}
    </div>
  );
}
