// Browsers slow down timers in hidden tabs to one a minute. Timers in a worker keep their pace.
setInterval(() => postMessage(0), 1000);
