import { FIELD } from './config.js';

const metre = d => Math.max(1, Math.round(d)) + ' metres';
const shots = { shot:'shot', drive:'power drive', volley:'volley', bicycle:'overhead kick', curl:'curling effort', header:'header' };
const restarts = { throwin:'throw-in', goalkick:'goal kick', penalty:'penalty', corner:'corner', freekick:'free kick' };

// Only send a small, serializable description across the room. Guests can
// make their own pacing, voice and model decisions irrespective of the host.
export function eventFacts(m, type, d = {}) {
  const p = d.p || d.toucher || d.gk || d.fouler;
  const team = d.team || d.scorer || p?.team;
  const z = (p?.pos.z || 0) * (team?.dir || 1);
  const wide = Math.abs(z) > FIELD.halfW * 0.43;
  const zone = wide ? (z < 0 ? 'on the left' : 'on the right')
    : p && p.pos.x * team.dir > FIELD.halfL * 0.66 ? 'in the final third' : 'through the middle';
  return {
    type, player:p?.name, team:team?.def.name, side:team?.key, zone,
    from:d.from?.name, opponent:d.opponent?.name || d.victim?.name,
    passed:d.passed, cut:d.cut, held:d.held, og:!!d.og, kind:d.kind, dist:d.dist,
    high:d.high, first:d.first, clock:m.clockText().split(' ')[0],
    a:m.teamA.def.code, b:m.teamB.def.code, home:m.scoreA, away:m.scoreB,
  };
}

export class PlayByPlay {
  constructor() {
    this.shots = {A:0,B:0};
    this.chain = 0;
    this.history = [];
  }
  describe(f) {
    const {type,player:p,team,zone,side,opponent,from} = f;
    const score = f.a+' '+f.home+'–'+f.away+' '+f.b;
    const shot = this.shot;
    if (['own','save','goal','setpiece','kickoff','half','full','nearMiss','tackle'].includes(type)) this.shot = null;
    if (type !== 'own' && type !== 'skill') this.chain = 0;
    let line, priority = 2;
    switch (type) {
      case 'own':
        this.chain = f.passed ? (side === this.side ? this.chain+1 : 1) : 0;
        this.side = side;
        priority = 0;
        if (f.passed && from) line = from+' finds '+p+' '+zone+'.';
        else if (f.cut && from) {
          priority = 1;
          line = p+' cuts out the pass from '+from+' '+zone+'.';
        } else if (p) line = p+' takes control '+zone+' for '+team+'.';
        break;
      case 'tackle':
        priority = 1;
        line = p+' wins it from '+opponent+' '+zone+'.';
        break;
      case 'skill':
        line = p+' slips the ball through '+opponent+'’s legs!';
        break;
      case 'shot':
        this.shots[side]++;
        this.shot = f;
        line = p+' with '+(f.kind === 'bicycle' ? 'an ' : 'a ')+(shots[f.kind] || 'shot')+' from '+metre(f.dist)+'!';
        break;
      case 'save': {
        const target = shot && shot.side !== side ? shot.player+'’s '+shots[shot.kind] : 'the ball';
        line = p+(f.held ? ' holds ' : ' palms away ')+target+'.';
        break;
      }
      case 'goal': {
        priority = 3;
        const distance = shot && shot.player === p && shot.side === side ? ' from '+metre(shot.dist) : '';
        line = (f.og ? 'Own goal by '+p+'!' : (p || team)+' scores'+distance+'!')+' '+score+'.';
        break;
      }
      case 'nearMiss': line = (p || team)+(f.high ? ' sends it over the bar.' : ' sends it just wide.'); break;
      case 'woodwork': line = (p || team)+' hits the '+(f.kind === 'bar' ? 'crossbar' : 'post')+'!'; break;
      case 'foul': line = p+' fouls '+opponent+'.'; break;
      case 'setpiece':
        priority = ['throwin','goalkick'].includes(f.kind) ? 0 : 1;
        line = team+' have a '+restarts[f.kind]+(p ? '. '+p+' to take it.' : '.');
        break;
      case 'kickoff':
        if (!f.first) return null;
        line = f.a+' against '+f.b+'. '+team+' kick off.';
        break;
      case 'half': line = 'Half-time. '+score+'.'; break;
      case 'full': priority = 3; line = 'Full-time. '+score+'.'; break;
      case 'golden': line = score+'. Next goal wins.'; break;
      default: return null;
    }
    if (!line) return null;
    this.history.push(f.clock+' '+line);
    this.history = this.history.slice(-5);
    return {line, priority};
  }

  // Let the analyst choose a relevant angle and wording from live evidence.
  // Free-form generated text never goes on air, even if the model hallucinates.
  options(f) {
    const lines = [];
    if (this.chain >= 3) lines.push(f.team+' have just linked '+this.chain+' passes.',this.chain+' passes together now for '+f.team+'.');
    if (f.type === 'shot') {
      lines.push(f.team+' have taken '+this.shots[f.side]+(this.shots[f.side] === 1 ? ' shot' : ' shots')+' since we joined.');
      lines.push(f.player+' took that on '+f.zone+', '+metre(f.dist)+' out.');
    }
    if (f.type === 'goal') {
      const diff = Math.abs(f.home-f.away);
      lines.push(diff===0 ? f.team+' have pulled level.' : (f.side==='A'?f.home>f.away:f.away>f.home)
        ? f.team+' lead by '+diff+'.' : f.team+' still trail by '+diff+'.');
    }
    if (['goal','save','nearMiss','woodwork','shot','half'].includes(f.type) && this.shots.A+this.shots.B) {
      lines.push('Attempts since we joined — '+f.a+' '+this.shots.A+', '+f.b+' '+this.shots.B+'.');
    }
    return lines;
  }
}

export function chooseAnalysis(text, choices) {
  if (!/^\s*\d\s*$/.test(text || '')) return null;
  return choices[Number(text)-1] || null;
}
