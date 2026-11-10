"use client";

import { ShaderGradient, ShaderGradientCanvas } from "@shadergradient/react";

export default function LoginGradient() {
  return (
    <ShaderGradientCanvas
      style={{ position: "absolute", inset: 0 }}
      pixelDensity={3}
      fov={45}
      pointerEvents="none"
      lazyLoad={false}
    >
      <ShaderGradient
        control="props"
        animate="on"
        brightness={1.1}
        cAzimuthAngle={180}
        cDistance={3.91}
        cPolarAngle={115}
        cameraZoom={1}
        color1="#000000"
        color2="#f5f9ff"
        color3="#000000"
        envPreset="city"
        grain="off"
        lightType="3d"
        positionX={-0.5}
        positionY={0.1}
        positionZ={0}
        range="disabled"
        rangeEnd={40}
        rangeStart={0}
        reflection={0.1}
        rotationX={0}
        rotationY={0}
        rotationZ={235}
        shader="defaults"
        type="plane"
        uAmplitude={0}
        uDensity={1.2}
        uFrequency={5.5}
        uSpeed={0.7}
        uStrength={1.6}
        uTime={0.2}
        wireframe={false}
      />
    </ShaderGradientCanvas>
  );
}
