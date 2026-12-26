import { bot } from './people.js';
const looks = [['bunny', 'violet', 'none'], ['hex', 'sky', 'helmet'], ['flower', 'orange', 'beret'], ['block', 'blue', 'tie'], ['round', 'green', 'glasses'], ['cat', 'yellow', 'none'], ['bear', 'pink', 'bow']];
document.querySelector('.wave').append(...looks.map(([shape, color, wear]) => { const s = document.createElement('span'); s.className = 'seal'; s.append(bot({ shape, color, wear })); return s; }));
