import type { RaceEvent } from './raceEngine';

export interface CommentaryMessage {
  id: number;
  text: string;
  tone: 'neutral' | 'exciting' | 'spurt' | 'victory';
}

const SURGE_TEMPLATES = [
  (name: string, rank: number) => `엄청난 뒷심! ${name} 선수가 ${rank}위까지 순위를 무섭게 끌어올립니다!`,
  (name: string, rank: number) => `폭발적인 스퍼트! ${name} 선수가 단숨에 ${rank}위로 도약합니다!`,
  (name: string, rank: number) => `무서운 기세! ${name} 선수, 앞선 주자들을 연달아 제치며 ${rank}위 진입!`,
];

const LEAD_CHANGE_TEMPLATES = [
  (name: string) => `선두권 대혼전! ${name} 선수가 1위로 치고 나갑니다!`,
  (name: string) => `선두 교체! ${name} 선수가 단독 선두로 올라섭니다!`,
  (name: string) => `치열한 선두 다툼! 이번엔 ${name} 선수가 가장 앞서 달립니다!`,
];

const GENERAL_TEMPLATES = [
  (leader: string, second: string) =>
    `${leader} 선수가 선두를 지키는 가운데, ${second} 선수가 바짝 추격하고 있습니다!`,
  (leader: string, second: string) =>
    `숨 막히는 레이스! ${leader} 선수와 ${second} 선수의 간격이 아주 좁습니다!`,
  (leader: string, _second: string, count: number) =>
    `${count}명의 주자가 엎치락뒤치락! 현재 선두는 ${leader} 선수입니다!`,
];

export function buildEventCommentary(
  event: RaceEvent,
  runnerCount: number,
): { text: string; tone: CommentaryMessage['tone']; priority: 'low' | 'medium' | 'high' | 'critical' } | null {
  switch (event.type) {
    case 'race_start':
      return {
        text: `탕! ${runnerCount}명의 주자가 힘차게 출발합니다!`,
        tone: 'exciting',
        priority: 'critical',
      };
    case 'lead_change': {
      const fn = LEAD_CHANGE_TEMPLATES[Math.floor(Math.random() * LEAD_CHANGE_TEMPLATES.length)];
      return {
        text: fn(event.runnerName ?? '선두 주자'),
        tone: 'exciting',
        priority: 'high',
      };
    }
    case 'big_surge': {
      const fn = SURGE_TEMPLATES[Math.floor(Math.random() * SURGE_TEMPLATES.length)];
      return {
        text: fn(event.runnerName ?? '주자', event.rank ?? 10),
        tone: 'exciting',
        priority: 'medium',
      };
    }
    case 'final_spurt':
      return {
        text: '마지막 스퍼트 구간! 끝까지 알 수 없는 대역전 승부가 시작됩니다!',
        tone: 'spurt',
        priority: 'critical',
      };
    case 'first_finish':
      return {
        text: `${event.runnerName ?? '우승자'} 선수, 1위로 결승선을 통과합니다! 대단한 레이스입니다!`,
        tone: 'victory',
        priority: 'critical',
      };
    case 'all_finish':
      return {
        text: `전원 완주 완료! ${runnerCount}명 모두 끝까지 멋진 레이스를 펼쳤습니다!`,
        tone: 'victory',
        priority: 'critical',
      };
    default:
      return null;
  }
}

export function buildPeriodicCommentary(
  leaderName: string,
  secondName: string,
  runnerCount = 49,
): string {
  const fn = GENERAL_TEMPLATES[Math.floor(Math.random() * GENERAL_TEMPLATES.length)];
  return fn(leaderName, secondName, runnerCount);
}
