import * as THREE from 'three';

// One transparent billboard per scene, anchored to the point of contact.
// Slivers and print dots sit outside the ball so the shot stays readable.
export class Impact {
  constructor(scene) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 256;
    const c = cv.getContext('2d');
    c.translate(128,128);
    for (let i=0; i<21; i++) {
      c.rotate(2*Math.PI/21);
      c.fillStyle = ['#fefdc7','#ff6068','#ffffff','#9dffdb'][i%4];
      c.beginPath();
      c.moveTo(38,-3);
      c.lineTo(72 + i*43%53,0);
      c.lineTo(42,5);
      c.fill();
      c.beginPath();
      c.arc(58,10,2+i%3,0,Math.PI*2);
      c.fill();
    }
    const map = new THREE.CanvasTexture(cv);
    map.colorSpace = THREE.SRGBColorSpace;
    this.mark = new THREE.Sprite(new THREE.SpriteMaterial({map, transparent:true, depthWrite:false}));
    this.mark.visible = false;
    scene.add(this.mark);
  }
  burst(x,y,z) {
    this.mark.position.set(x,y,z);
    this.mark.visible = true;
    this.start = performance.now();
    this.update();
  }
  update() {
    if (!this.mark.visible) return;
    const progress = Math.min(1,(performance.now()-this.start)/320);
    this.mark.scale.setScalar(1.4 + 4 * Math.sqrt(progress));
    this.mark.material.opacity = 1-progress*progress;
    this.mark.visible = progress < 1;
  }
}
