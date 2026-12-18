// One-off visual effects triggered by events:
//   plane()    paper plane carrying a file from one station to another (handoff)
//   puff()     burst of cartoon smoke/stars (landing, error)
//   tapRing()  little ring where you tapped to walk
//   confetti() party when the run completes
// All of them live in a list and update themselves until they finish.
import * as THREE from 'three';
import { add, canvasTex, FONT, INK } from './toolkit.js';

export function createEffects(root) {
  const live = []; // active effects: { update(dt) → false when finished }

  function plane(from, to, file, color, onLand) {
    const a = from.clone().setY(2.6);
    const b = to.clone().setY(2.6);
    const curve = new THREE.QuadraticBezierCurve3(a, a.clone().lerp(b, 0.5).setY(10), b);
    const g = new THREE.Group();
    root.add(g);
    const geo = new THREE.ConeGeometry(0.42, 1.2, 3);
    geo.rotateX(Math.PI / 2);
    add(g, geo, '#ffffff', { s: [1.7, 0.6, 1.7], outline: 0.08 });
    // file-name tag that always faces the camera
    const tex = canvasTex(256, 64, (c) => {
      c.fillStyle = '#ffffff';
      c.strokeStyle = INK;
      c.lineWidth = 6;
      c.beginPath();
      c.roundRect(4, 4, 248, 56, 18);
      c.fill();
      c.stroke();
      c.fillStyle = color;
      c.beginPath();
      c.arc(32, 32, 10, 0, 7);
      c.fill();
      c.fillStyle = INK;
      c.font = `800 28px ${FONT}`;
      c.fillText(file, 52, 42);
    });
    // sizeAttenuation off: the tag keeps the same screen size, near or far
    const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, sizeAttenuation: false }));
    tag.scale.set(0.15, 0.0375, 1);
    tag.renderOrder = 10;
    root.add(tag);
    // dotted trail
    const dots = [];
    const dotGeo = new THREE.SphereGeometry(0.08, 6, 6);
    const dotMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    for (let i = 0; i < 14; i++) {
      const d = new THREE.Mesh(dotGeo, dotMat);
      d.visible = false;
      root.add(d);
      dots.push(d);
    }
    let t = 0;
    const DUR = 2.8;
    live.push({
      update(dt) {
        t += dt / DUR;
        const u = Math.min(1, t);
        const e = u < 0.5 ? 2 * u * u : 1 - (-2 * u + 2) ** 2 / 2; // ease in-out
        g.position.copy(curve.getPoint(e));
        g.lookAt(curve.getPoint(Math.min(1, e + 0.02)));
        g.rotation.z += Math.sin(t * 12) * 0.15; // little wobble
        tag.position.copy(g.position).add(new THREE.Vector3(0, 1.0, 0));
        dots.forEach((d, i) => {
          const k = e - (i + 1) * 0.03;
          d.visible = k > 0.02;
          if (d.visible) d.position.copy(curve.getPoint(k));
        });
        if (u >= 1) {
          root.remove(g, tag, ...dots);
          onLand?.(b);
          return false;
        }
        return true;
      },
    });
  }

  const puffGeo = new THREE.IcosahedronGeometry(0.3, 0);
  // size: 1 = smoke puffs; small values = droplets (they also fly up more and grow less)
  function puff(at, color = '#ffffff', n = 10, power = 1, size = 1) {
    const mat = new THREE.MeshBasicMaterial({ color, transparent: true });
    const parts = [];
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(puffGeo, mat);
      const a = (i / n) * Math.PI * 2;
      m.position.copy(at);
      const up = size < 1 ? 3 + Math.random() * 3 : 1.5 + Math.random() * 2;
      m.userData.v = new THREE.Vector3(Math.cos(a) * 2.5 * power, up * power, Math.sin(a) * 2.5 * power);
      m.scale.setScalar(size);
      root.add(m);
      parts.push(m);
    }
    let life = 0;
    live.push({
      update(dt) {
        life += dt;
        for (const m of parts) {
          m.position.addScaledVector(m.userData.v, dt);
          m.userData.v.multiplyScalar(0.92);
          if (size < 1) m.userData.v.y -= 14 * dt; // droplets fall back down
          m.scale.setScalar(size * (1 + life * (size < 1 ? 0.3 : 2)));
        }
        mat.opacity = Math.max(0, 1 - life / 0.8);
        if (life > 0.8) {
          root.remove(...parts);
          return false;
        }
        return true;
      },
    });
  }

  const ringGeo = new THREE.RingGeometry(0.35, 0.5, 24);
  ringGeo.rotateX(-Math.PI / 2);
  function tapRing(at) {
    const mat = new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, depthWrite: false });
    const m = new THREE.Mesh(ringGeo, mat);
    m.position.set(at.x, 0.2, at.z);
    root.add(m);
    let life = 0;
    live.push({
      update(dt) {
        life += dt;
        m.scale.setScalar(1 + life * 2.5);
        mat.opacity = Math.max(0, 1 - life / 0.6);
        if (life > 0.6) {
          root.remove(m);
          return false;
        }
        return true;
      },
    });
  }

  function confetti(center, lite) {
    const n = lite ? 90 : 180;
    const cols = ['#ef4444', '#f59e0b', '#fde047', '#22c55e', '#3b82f6', '#8b5cf6', '#ec4899'];
    const geo = new THREE.PlaneGeometry(0.22, 0.12);
    const inst = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), n);
    const P = [];
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      c.set(cols[i % cols.length]);
      inst.setColorAt(i, c);
      const a = Math.random() * Math.PI * 2;
      const sp = 3 + Math.random() * 7;
      P.push({
        p: new THREE.Vector3(center.x, 3.5, center.z),
        v: new THREE.Vector3(Math.cos(a) * sp, 9 + Math.random() * 8, Math.sin(a) * sp),
        r: new THREE.Euler(Math.random() * 6, Math.random() * 6, 0),
        w: (Math.random() - 0.5) * 12,
      });
    }
    root.add(inst);
    const dummy = new THREE.Object3D();
    let life = 0;
    live.push({
      update(dt) {
        life += dt;
        P.forEach((q, i) => {
          q.v.y -= 9 * dt;
          q.v.multiplyScalar(0.985);
          if (q.v.y < -2.5) q.v.y = -2.5; // flutter down slowly
          q.p.addScaledVector(q.v, dt);
          q.r.x += q.w * dt;
          q.r.y += q.w * 0.7 * dt;
          dummy.position.copy(q.p);
          dummy.rotation.copy(q.r);
          dummy.updateMatrix();
          inst.setMatrixAt(i, dummy.matrix);
        });
        inst.instanceMatrix.needsUpdate = true;
        if (life > 6) {
          root.remove(inst);
          return false;
        }
        return true;
      },
    });
  }

  // Leaves shaken out of a tree: little flat leaves that flutter down,
  // rest on the grass for a moment, then disappear.
  const leafGeo = new THREE.CircleGeometry(0.1, 5);
  leafGeo.scale(1, 0.55, 1);
  function leaves(at, color, n = 8, spread = 1.4) {
    const mat = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, transparent: true });
    const inst = new THREE.InstancedMesh(leafGeo, mat, n);
    const P = [];
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * spread;
      P.push({
        p: new THREE.Vector3(at.x + Math.cos(a) * r, at.y + (Math.random() - 0.3) * spread, at.z + Math.sin(a) * r),
        v: new THREE.Vector3((Math.random() - 0.5) * 1.5, Math.random() * 1.5, (Math.random() - 0.5) * 1.5),
        r: new THREE.Euler(Math.random() * 6, Math.random() * 6, 0),
        w: 3 + Math.random() * 5,
        ph: Math.random() * 6,
      });
    }
    root.add(inst);
    const dummy = new THREE.Object3D();
    let life = 0;
    live.push({
      update(dt) {
        life += dt;
        P.forEach((q, i) => {
          if (q.p.y > 0.03) {
            q.v.y = Math.max(-1.3, q.v.y - 6 * dt); // leaves fall slowly…
            q.p.x += (q.v.x + Math.sin(life * q.w + q.ph) * 0.9) * dt; // …and swing side to side
            q.p.z += (q.v.z + Math.cos(life * q.w * 0.8 + q.ph) * 0.6) * dt;
            q.p.y += q.v.y * dt;
            q.r.x += q.w * dt;
            q.r.z += q.w * 0.6 * dt;
          } else {
            q.p.y = 0.03;
            q.r.set(-Math.PI / 2, 0, q.r.z); // lie flat on the grass
          }
          dummy.position.copy(q.p);
          dummy.rotation.copy(q.r);
          dummy.updateMatrix();
          inst.setMatrixAt(i, dummy.matrix);
        });
        inst.instanceMatrix.needsUpdate = true;
        mat.opacity = Math.min(1, (6 - life) / 1.5);
        if (life > 6) {
          root.remove(inst);
          return false;
        }
        return true;
      },
    });
  }

  function update(dt) {
    for (let i = live.length - 1; i >= 0; i--) if (!live[i].update(dt)) live.splice(i, 1);
  }

  return { plane, puff, tapRing, confetti, leaves, update, live };
}
