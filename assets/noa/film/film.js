// The film loads only when someone asks to watch it.
{
  const box = document.getElementById('film'), play = document.getElementById('play');
  play?.addEventListener('click', () => {
    const video = Object.assign(document.createElement('video'), {src:box.dataset.film, controls:true, autoplay:true, playsInline:true});
    box.replaceChildren(video);
    video.focus();
  });
}
