import { useEffect } from "react";
import { animate, motion, useMotionValue, useTransform } from "framer-motion";
import { ballFlightSeconds } from "../constants/gameConfig";

// Positions are percentages of the pitch height (0 = batter's end, 100 = bowler's end)
const RELEASE_TOP = 78;
const BAT_TOP = 20;
const RELEASE_HEIGHT = 44; // px the ball is above the ground when it leaves the hand

export const runUpSeconds = (delivery) => (delivery.runUp === "long" ? 0.55 : 0.3);

// Sideways position (% of pitch width) at progress t (0 release -> 1 batter), b = bounce point.
// Swing bends the ball in the air; spin changes its direction after it pitches.
const leftAt = (path, t, b) => {
  const afterBounce = t <= b ? 0 : (t - b) / (1 - b);
  switch (path) {
    case "outswing":
      return 48 + 15 * Math.pow(t, 1.7);
    case "inswing":
      return 54 - 15 * Math.pow(t, 1.7);
    case "offspin":
      return 53 - 3 * Math.min(t / b, 1) - 17 * Math.pow(afterBounce, 0.9);
    case "legspin":
      return 47 + 3 * Math.min(t / b, 1) + 17 * Math.pow(afterBounce, 0.9);
    default:
      return 50;
  }
};

// How high above the ground the ball is at progress t
const heightAt = (t, b, bounceHeight) => {
  if (t <= b) return RELEASE_HEIGHT * (1 - Math.pow(t / b, 2));
  const u = (t - b) / (1 - b);
  return bounceHeight * Math.sin(Math.PI * u) + 16 * u;
};

const topAt = (t) => RELEASE_TOP + (BAT_TOP - RELEASE_TOP) * t;

/** The ball travelling from the bowler to the batter, shaped by the delivery type. */
export default function DeliveryBall({ delivery }) {
  const progress = useMotionValue(0);
  const flight = ballFlightSeconds[delivery.speed] ?? 1;
  const runUp = runUpSeconds(delivery);
  const b = delivery.bounceAt;

  useEffect(() => {
    progress.set(0);
    const controls = animate(progress, 1, { duration: flight, delay: runUp, ease: "linear" });
    return () => controls.stop();
  }, [progress, flight, runUp]);

  const left = useTransform(progress, (t) => `${leftAt(delivery.path, t, b)}%`);
  const top = useTransform(progress, (t) => `${topAt(t)}%`);
  const lift = useTransform(progress, (t) => -heightAt(t, b, delivery.bounceHeight));
  const size = useTransform(progress, (t) => 0.75 + 0.45 * t);
  const turn = useTransform(progress, (t) => t * (delivery.path.endsWith("spin") ? 1440 : 720));
  const visible = useTransform(progress, (t) => (t > 0 && t < 0.97 ? 1 : 0));
  const shadowSize = useTransform(progress, (t) => 1 / (1 + heightAt(t, b, delivery.bounceHeight) * 0.03));

  const landLeft = leftAt(delivery.path, b, b);
  const landTop = topAt(b);

  return (
    <div className="delivery-layer" aria-hidden="true">
      <motion.span className="delivery-shadow" style={{ left, top, scale: shadowSize, opacity: visible }} />
      <motion.span
        className="delivery-ball"
        style={{ left, top, y: lift, scale: size, rotate: turn, opacity: visible, "--ball-color": delivery.color }}
      />
      {/* dust where it pitches: shows the length (yorker at the toes, bouncer short) */}
      <motion.span
        className="delivery-dust"
        style={{ left: `${landLeft}%`, top: `${landTop}%`, borderColor: delivery.color }}
        initial={{ scale: 0.3, opacity: 0 }}
        animate={{ scale: [0.3, 1.7], opacity: [0.95, 0] }}
        transition={{ delay: runUp + flight * b, duration: 0.5, ease: "easeOut" }}
      />
    </div>
  );
}

/** Bowler with a run-up and bowling arm; long run-up for pace, short skip for spin. */
export function BowlerFigure({ delivery, ballKey, color, isAnimating }) {
  const runUp = delivery ? runUpSeconds(delivery) : 0.3;
  const back = delivery?.runUp === "short" ? 14 : 34;
  return (
    <motion.div
      key={`runup-${ballKey}`}
      className="bowler-runup"
      initial={{ y: delivery ? back : 0 }}
      animate={{ y: 0 }}
      transition={{ duration: runUp, ease: "easeOut" }}
    >
      <motion.div
        className="bowler"
        animate={{ y: isAnimating ? -6 : 0 }}
        transition={{ duration: 0.2, repeat: isAnimating ? Infinity : 0, repeatType: "reverse" }}
        style={{ backgroundColor: color }}
      />
      {delivery && (
        <motion.i
          className="bowler-arm"
          initial={{ rotate: -40 }}
          animate={{ rotate: [-40, -40, 250] }}
          transition={{ duration: runUp + 0.12, times: [0, 0.7, 1], ease: "easeOut" }}
        />
      )}
    </motion.div>
  );
}
