window.__timelines = window.__timelines || {};

// Plan the camera by the centre of the source region in pixels.
window.scene = function (id, length) {
  const timeline = gsap.timeline({paused: true});
  const select = name => '#' + id + ' .' + name;
  const position = (x, y, scale) => ({x: 864 - x * scale, y: 415 - y * scale, scale});

  function camera(name, at, x, y, scale, duration = 0) {
    const target = select(name);
    const frame = position(x, y, scale);
    if (duration) {
      timeline.to(target, {...frame, duration, ease: 'power2.inOut'}, at);
    } else {
      timeline.set(target, frame, at);
    }
  }

  function reveal(name, at, duration = .42) {
    timeline.fromTo(select(name), {clipPath: 'inset(0 0 100% 0)'}, {
      clipPath: 'inset(0 0 0% 0)', ease: 'power3.out', duration
    }, at);
  }

  function title(name, at, end) {
    timeline.fromTo(select(name), {opacity: 0, y: 18}, {
      opacity: 1, y: 0, duration: .36, ease: 'power3.out'
    }, at);
    if (end) timeline.to(select(name), {opacity: 0, y: -10, duration: .2}, end - .2);
  }

  function finish() {
    timeline.to({}, {duration: length}, 0);
    window.__timelines[id] = timeline;
  }
  return {timeline, select, camera, reveal, title, finish};
};
