// fallback.js: what visitors see when the live piece can't run.
//
// With no webcam, a blocked camera or a failed load, the demo video plays in
// the same frame with a "try it live" button. Until media/demo.mp4 exists
// (see media/README.md), only the words and the button show.

const Fallback = {
  el: document.getElementById('fallback'),

  show(words) {
    const video = this.el.querySelector('video');
    this.el.querySelector('p').textContent = words;
    this.el.querySelector('button').onclick = () => location.reload();
    if (this.el.hidden) {
      video.onloadeddata = () => {
        video.hidden = false;
        this.el.classList.add('playing');
        video.play().catch(() => {}); // If refused, the first frame still shows.
      };
      video.src = 'media/demo.mp4';
      video.load();
    }
    this.el.hidden = false;
  },

  hide() {
    this.el.hidden = true;
  },
};
