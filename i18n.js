// ==========================================
// TANK CLASH - Localization Module (i18n.js)
// Supports: 'ko' (한글), 'en' (ENG), 'es' (ESP)
// Auto-detects device locale on first launch:
//   Korean -> 'ko', Spanish -> 'es', All others -> 'en'
// ==========================================

(function (root) {
  'use strict';

  const SUPPORTED = ['ko', 'en', 'es'];

  function normalizeLocaleTag(tag) {
    if (!tag || typeof tag !== 'string') return '';
    return tag.trim().toLowerCase().split(/[-_@]/)[0];
  }

  function detectDeviceLanguage() {
    const candidates = [];
    try {
      if (root.TankClashAndroid && typeof root.TankClashAndroid.getDeviceLanguage === 'function') {
        candidates.push(root.TankClashAndroid.getDeviceLanguage());
      }
    } catch (e) {}
    try {
      if (Array.isArray(navigator.languages)) {
        for (const l of navigator.languages) candidates.push(l);
      }
      if (navigator.language) candidates.push(navigator.language);
      if (navigator.userLanguage) candidates.push(navigator.userLanguage);
      if (Intl && Intl.DateTimeFormat) {
        candidates.push(Intl.DateTimeFormat().resolvedOptions().locale);
      }
    } catch (e) {}

    for (const raw of candidates) {
      const base = normalizeLocaleTag(raw);
      if (!base) continue;
      if (base === 'ko') return 'ko';
      if (base === 'es') return 'es';
      // First explicit primary device language is neither Korean nor Spanish -> strictly English
      return 'en';
    }
    return 'en';
  }

  const TRANSLATIONS = {
    ko: {
      page_title: '탱크 클래시 (Tank Clash) - 1~4인 턴제 대포 게임',
      brand_sub: '탱크 클래시 · 1~4P BATTLE',
      stat_win_lbl: '승',
      stat_lose_lbl: '패',
      stat_pill_title: '나의 멀티/싱글 통합 전적',
      sound_toggle_title: '사운드 켜기/끄기',
      lang_group_aria: '언어 선택',

      hero_title: '탱크 클래시',
      hero_desc: '바람과 지형 굴곡을 계산해 포물선 탄도로 상대를 격파하세요!',
      nick_tag: '👤 닉네임',
      nick_placeholder: '닉네임 입력 (예: 명사수)',
      nick_warn: '⚠️ 게임을 시작하기 전에 닉네임을 입력해 주세요!',
      rank_badge_title: '현재 계급 아이콘',
      rank_badge_tooltip: '현재 선택: 챕터 {ch} · {lv}단계 ({rank}) | 최고 도달: 챕터 {maxCh} · {maxLv}단계',
      rank_badge_toast: '🎖️ 현재 CH.{ch} · {lv}단계 ({rank}) | 최고 기록: CH.{maxCh} · {maxLv}단계 ({maxRank})',
      stage_select_lbl: '도전 단계',
      stage_change_btn: '단계 변경',
      sp_modal_title: '🎯 도전 챕터 & 단계 선택',
      sp_best_fmt: '최고 도달: CH.{maxCh} · {maxLv}단계 ({maxRank})',
      sp_step1_lbl: '1. 챕터(채널) 선택',
      sp_step2_lbl: '2. 단계 선택 (1~30단계)',
      sp_legend_elite: '🔥 Lv.15+ 정예 AI',
      sp_ch1_tab: '챕터 1',
      sp_ch1_mode: 'AI 1명 (1:1)',
      sp_ch2_tab: '챕터 2',
      sp_ch2_mode: 'AI 2명 (1:2)',
      sp_ch3_tab: '챕터 3',
      sp_ch3_mode: 'AI 3명 (1:3)',
      sp_ch_progress_fmt: '챕터 {ch} 도달: {hi} / 30단계 · 해금된 단계를 눌러 선택하세요',
      sp_selected_toast: '🎯 챕터 {ch} · {lv}단계 ({rank})로 설정되었습니다!',
      stage_opt_ch1: '챕터 1 · AI 1명 (1:1)',
      stage_opt_ch2: '챕터 2 · AI 2명 협공 (1:2)',
      stage_opt_ch3: '챕터 3 · AI 3명 협공 (1:3)',
      stage_opt_item: 'Ch.{ch} · {lv}단계 ({rank})',
      setup_camp_title_fmt: '챕터 {ch} · {lv}단계 ({rank})',
      setup_camp_sub_fmt: '최고 도달: 챕터 {maxCh} · {maxLv}단계 ({maxRank})',
      setup_camp_sub_allclear: '👑 전 챕터(Ch.1~3 · 30단계) 완전 정복 달성!',
      toast_ch2_locked: '🔒 챕터 1 (30단계)을 완료해야 챕터 2 (1:2)가 활성화됩니다!',
      toast_ch3_locked: '🔒 챕터 2 (30단계)을 완료해야 챕터 3 (1:3)이 활성화됩니다!',
      toast_ai_start_ch: '⚔️ 챕터 {ch} · {lv}/{maxLv}단계 [{tier}]{supply} · 나 vs AI {aiN}기 ({theme})',
      modal_ai_win_sub_ch: '챕터 {ch} (AI {c}기) 격파! 다음 {nextLv}단계 [{tier} · {rank}] 도전!',
      modal_ai_win_sub_elite15: '🔥 챕터 {ch} {nextLv}단계 ({rank}) 진입! 이제부터 AI 지능이 대폭 강화됩니다!',
      celeb_ch_badge: 'CHAPTER {ch} ALL CLEAR!',
      celeb_ch1_title: '🎉 챕터 1 (30단계) 완전 돌파!',
      celeb_ch1_desc: '축하합니다! 1:1 전장의 모든 적을 제압하고 최고 계급 원수에 도달했습니다!',
      celeb_ch1_unlock_pill: '🔓 챕터 2 (AI 2명 1:2 협공 모드) 활성화 완료!',
      celeb_ch2_title: '🔥 챕터 2 (30단계) 완전 돌파!',
      celeb_ch2_desc: '놀랍습니다! AI 2기의 협공을 모두 뚫고 30단계를 완벽히 정복했습니다!',
      celeb_ch2_unlock_pill: '🔓 최종 관문! 챕터 3 (AI 3명 1:3 협공 모드) 활성화 완료!',
      celeb_grand_badge: '👑 SUPREME GRAND CONQUEST · ALL 3 CHAPTERS CLEAR!',
      celeb_grand_title: '🏆 전설의 탄생! 챕터 3 최종 완전 정복!',
      celeb_grand_desc: '경이롭습니다! AI 3명의 포화를 모두 이겨내고 챕터 1·2·3 전 90개 전장을 완벽히 제패한 진정한 탱크 마스터입니다!',
      celeb_grand_pill: '🌟 최고 신화 계급 [원수 · GRAND MASTER] 영구 달성!',
      celebration_btn_home: '🏠 메인화면으로 돌아가기',

      mode_single_title: '싱글 게임 (1~4인)',
      mode_single_desc: '챕터 1~3 (1~30단계 돌파) · 로컬 교대 · 영점 연습',
      mode_single_arrow: '설정 ▶',
      mode_multi_title: '멀티 게임 (2~4인)',
      mode_multi_desc: '대기실 방 생성 · 참여 인원수(2~4명) 맞춤 대전',
      mode_multi_arrow: '입장 ▶',
      mode_guide_title: '게임설명 (가이드 & 스펙)',
      mode_guide_desc: '플레이 방법 · 포탄/탱크 스펙 · HP 차감표',
      mode_guide_arrow: '보기 ▶',
      privacy_link: '🔒 개인정보처리방침 (Privacy Policy)',

      btn_home_back: '◀ 홈으로',
      single_setup_title: '🤖 싱글 게임 설정',
      setup_play_mode_lbl: '플레이 방식 (챕터 1~3 · 각 30단계 돌파 모드)',
      tab_single_ai: '🤖 캠페인 AI 대전 (Ch.1~3)',
      tab_single_local: '👥 한 기기 교대 (2~4인)',

      cnt_badge_2p: '2인용',
      cnt_badge_3p: '3인용',
      cnt_badge_4p: '4인용',
      cnt_badge_1p: '1인용',
      ch1_badge: 'CHAPTER 1 · 1:1',
      ch2_badge: 'CHAPTER 2 · 1:2',
      ch3_badge: 'CHAPTER 3 · 1:3',
      ai_1_title: '챕터 1 · AI 1명',
      ai_1_sub: '1~30단계 (나 vs AI 1기)',
      ai_2_title: '챕터 2 · AI 2명 협공',
      ai_2_sub: '1:2 대결 · 챕터 1 완료 시 해금',
      ai_2_sub_unlocked: '1:2 협공 (해금됨 · 최고 {lv}단계)',
      ai_3_title: '챕터 3 · AI 3명 협공',
      ai_3_sub: '1:3 최종전 · 챕터 2 완료 시 해금',
      ai_3_sub_unlocked: '1:3 협공 (해금됨 · 최고 {lv}단계)',
      ai_0_title: '영점 사격 연습',
      ai_0_sub: 'AI 없이 표적 맞히기',
      local_2_title: '로컬 2인 대전',
      local_2_sub: '1P vs 2P 순서 교대',
      local_3_title: '로컬 3인 대전',
      local_3_sub: '1P~3P 순서 교대',
      local_4_title: '로컬 4인 대전',
      local_4_sub: '1P~4P 순서 교대',

      setup_tank_lbl: '내 탱크 선택',
      tank_cannon_name: '캐논',
      tank_cannon_desc: '밸런스 표준형',
      tank_duke_name: '헤비듀크',
      tank_duke_short: '듀크',
      tank_duke_desc: '강력한 화력형',
      tank_multi_name: '크레이터',
      tank_multi_desc: '지형 파괴 특화',
      tank_laser_name: '스피드',
      tank_laser_desc: '장거리 기동형',
      tank_sub_cannon: '밸런스형',
      tank_sub_duke: '고화력형',
      tank_sub_multi: '지형파괴형',
      tank_sub_laser: '기동강화형',

      setup_map_lbl: '전장 지형 (매 게임 랜덤 굴곡 생성)',
      map_random: '🎲 랜덤 지형',
      map_mountains: '🏔️ 험준한 설산',
      map_canyon: '🏜️ 붉은 대계곡',
      map_hills: '🌿 초원 구릉지',
      map_twinpeaks: '🌋 쌍봉 분지',
      map_terrace: '🏛️ 단차 고원',
      map_short_random: '🎲 랜덤',
      map_short_mountains: '🏔️ 설산',
      map_short_canyon: '🏜️ 계곡',
      map_short_hills: '🌿 구릉',
      map_short_twinpeaks: '🌋 쌍봉',
      map_short_terrace: '🏛️ 고원',

      supply_single_title: '🎁 출격 전 특수포탄 & 장갑 보너스 보급',
      supply_single_idle: '광고 시청 시 다음 전투에 고폭탄+1 · 더블샷+1 · 수리키트+1 · 최대HP+15 지급!',
      supply_single_armed: '보급 완료! 이번 전투에서 고폭탄 3발 · 더블샷 3발 · 수리 2개 · 장갑 +15HP로 출격합니다!',
      supply_btn_idle: '📺 광고 보고 보급받기',
      supply_btn_armed: '✅ 풀무장 보급 장착됨!',
      btn_start_single: '🚀 출격! 게임 시작',

      lobby_title: '🌐 멀티 대기실',
      ws_connecting: '연결중...',
      ws_online: '온라인',
      ws_offline: '오프라인',
      ws_disconnected: '연결끊김',
      btn_refresh_title: '방 목록 새로고침',
      room_title_placeholder: '방 제목 입력 (비워두면 자동 생성)',
      btn_create_room: '＋ 방 만들기',
      lobby_guide_html: '💡 방에 <strong>2명 참여 시 2인용</strong>, <strong>3명 참여 시 3인용</strong>, <strong>4명 참여 시 4인용</strong> 게임으로 진행됩니다!',
      room_list_header: '대기실 방 목록',
      empty_room_msg: '현재 생성된 방이 없습니다 — 상단의 [＋ 방 만들기]로 새 방을 만들어보세요!',

      btn_room_leave: '◀ 방 나가기',
      room_default_title: '탱크 클래시 방',
      room_tank_lbl: '내 탱크 기체 변경',
      room_map_lbl: '맵 지형',
      room_map_host: '(방장 선택)',
      room_map_host_edit: '(방장 변경 가능)',
      room_map_host_only: '(방장 전용)',
      stamp_1_btn: '👋 안녕!',
      stamp_1_msg: '👋 안녕하세요!',
      stamp_2_btn: '🚀 시작해요!',
      stamp_2_msg: '🚀 바로 시작해요!',
      stamp_3_btn: '⏳ 대기!',
      stamp_3_msg: '⏳ 한 분만 더 기다려요',
      stamp_4_btn: '🔥 가즈아!',
      stamp_4_msg: '🔥 재밌게 해봐요!',
      supply_room_title: '🎁 특수포탄 & 장갑 보너스 보급',
      supply_room_idle: '고폭탄+1 · 더블샷+1 · 수리+1 · HP+15',
      supply_room_armed: '다음 멀티 전투에 풀무장 보급 자동 적용!',
      supply_room_btn_idle: '📺 광고 보급',
      supply_room_btn_armed: '✅ 보급 완료',
      guest_wait_default: '⏳ 방장이 게임을 시작하기를 기다리는 중입니다...',

      btn_battle_exit: '◀ 나가기',
      minimap_title: '미니맵 터치/드래그로 화면 좌우 이동',
      btn_focus: '🎯 포커스',
      btn_focus_title: '현재 턴 탱크로 카메라 이동',
      btn_battle_sound_title: '사운드',
      btn_recenter: '🎯 내 탱크로 돌아가기',
      turn_cd_wrap_title: '30초 안에 발사하지 않으면 임의로 자동 발사됩니다',
      turn_cd_label: '발사 제한시간 (30초)',
      turn_cd_urgent: '🚨 자동발사 임박!',
      turn_cd_enemy: '상대 턴 제한시간',

      wpn_normal: '일반탄',
      wpn_double: '더블샷',
      wpn_power: '고폭탄',
      wpn_teleport: '이동탄',
      wpn_heal: '수리+35',
      pc_key_hint: 'PC: 방향키(이동/각도) · Space(파워차징) · 화면드래그(좌우 정찰)',
      ctrl_move: '이동',
      facing_right: '우 ▶',
      facing_left: '◀ 좌',
      fuel_title: '이번 턴 남은 이동 연료',
      ctrl_angle: '각도',
      btn_scatter: '산개',
      btn_scatter_title: '일반탄·더블샷·고폭탄 발사 후 비행 중 누르면 5발로 분리되어 아래로 산개합니다 (1발당 파괴력 20% · 게임당 5회 제한)',
      scatter_cnt_fmt: '{n}/{max}회',
      ctrl_power: '파워',
      power_track_title: '터치/드래그하여 파워 조절 (주황색 눈금 = 직전 발사 파워)',
      btn_fire: '발사!',
      btn_heal_fire: '수리!',

      web_ad_txt: '탱크 클래시 (Tank Clash) · Google AdMob 광고 지원 게임',
      web_ad_privacy: '개인정보처리방침',

      modal_rematch_hint: '모두 재대결 선택 시 즉시 시작 · 30초 미선택 또는 1명이라도 나가기 선택 시 대기실로 이동',
      modal_reward_idle: '📺 광고 보고 풀무장 보급(+고폭탄·더블샷·수리·HP+15) 장착 후 진행!',
      modal_reward_armed: '✅ 풀무장 보급 장착 완료! (고폭탄+1·더블샷+1·수리+1·HP+15)',
      modal_btn_rematch_single: '🔄 새 맵에서 다시하기',
      modal_btn_rematch_multi: '🔄 재대결',
      modal_btn_rematch_waiting: '⏳ 재대결 대기중...',
      modal_btn_lobby: '🌐 대기실로',
      modal_btn_exit_single: '🚪 게임 나가기',
      modal_btn_exit_multi: '🏠 메인 화면',

      guide_bar_title: '📖 탱크 클래시 (Tank Clash) 게임설명',
      guide_intro_title: '탱크 클래시 (Tank Clash) 게임 소개',
      guide_intro_sub: '바람과 지형 고저차를 계산해 포물선 탄도로 상대를 격파하는 1~4인 턴제 포격 게임',
      guide_feat1_t: '📐 실시간 포물선 & 바람 물리',
      guide_feat1_p: '중력과 참가 탱크 모두 3턴마다 변화하는 바람(좌/우 풍속 0~15)이 포탄 궤적에 실시간으로 작용합니다.',
      guide_feat2_t: '🌋 지형 파괴 & 수장(낙사) 격파',
      guide_feat2_p: '포탄 폭발 시 지형이 깊게 파이며, 탱크가 수면(WATER) 아래로 빠지면 남은 체력과 관계없이 즉시 격파됩니다.',
      guide_feat3_t: '🤖 영점 조절 AI 싱글 모드 (1~4인)',
      guide_feat3_p: 'AI 1~3기를 추가해 2~4인용 대전을 즐기거나, 한 기기 교대 플레이(2~4인) 및 1인 사격 연습이 가능합니다.',
      guide_feat4_t: '🌐 실시간 멀티 대기실 (2~4인)',
      guide_feat4_p: '대기실 방에 참여한 인원수(2명→2인용, 3명→3인용, 4명→4인용)에 맞춰 실시간 온라인 대전이 진행됩니다.',

      guide_how_title: '플레이 방법 & 조작 가이드',
      guide_how_sub: '각 플레이어는 자신의 턴(제한시간 30초)마다 아래 순서로 행동합니다',
      guide_step1_t: '탱크 이동 & 방향 전환 (◀ / ▶)',
      guide_step1_p: '턴마다 충전되는 연료(⛽)를 사용해 유리한 고지대나 엄폐 지형으로 이동하고 사격 방향(좌/우)을 잡습니다.',
      guide_step2_t: '포신 각도 조절 (▲ / ▼) & 공중 산개 (💥)',
      guide_step2_p: '각도를 조절해 발사한 뒤, 일반탄·더블샷·고폭탄 비행 중 <strong>💥 산개</strong> 버튼을 누르면 포탄이 즉시 5발(1발당 화력 20%)로 분리 낙하합니다. (게임당 5회)',
      guide_step3_t: '무기(포탄) 선택 & 전장 정찰',
      guide_step3_p: '하단 무기 슬롯에서 사용할 탄을 고릅니다. 화면을 좌우로 드래그하거나 <strong>상단 HP 카드 / 미니맵</strong>을 터치하면 상대 위치와 거리를 즉시 확인할 수 있습니다.',
      guide_step4_t: '파워 조절 & 30초 내 발사 (🔥 발사!)',
      guide_step4_p: '30초 제한시간 게이지가 끝나기 전에 파워(10~100)를 맞춰 발사합니다. 30초 초과 시 임의 자동 발사되며, 주황색 눈금은 내 직전 턴 파워를 표시합니다.',
      guide_ctrl_mobile_t: '📱 스마트폰 / 마우스 조작',
      guide_ctrl_mobile_li1: '<strong>이동 / 각도 / 파워</strong>: 하단 버튼 터치 (길게 누르면 연속 조절) 또는 파워 게이지 드래그',
      guide_ctrl_mobile_li2: '<strong>화면 좌우 스크롤</strong>: 전장 배경을 손가락/마우스로 좌우 드래그 또는 미니맵 터치',
      guide_ctrl_mobile_li3: '<strong>상대 위치 확인</strong>: 상단 플레이어 HP 현황판 카드를 터치하면 해당 탱크로 카메라 이동',
      guide_ctrl_pc_t: '⌨️ PC 키보드 단축키',
      guide_ctrl_pc_li1: '<strong>← / → 방향키</strong>: 탱크 좌/우 이동 및 조준 방향 전환',
      guide_ctrl_pc_li2: '<strong>↑ / ↓ 방향키</strong>: 대포 포신 각도 올리기 / 내리기',
      guide_ctrl_pc_li3: '<strong>Spacebar (길게 누르기)</strong>: 파워 게이지 차징 후 떼면 즉시 발사',
      guide_ctrl_pc_li4: '<strong>Enter 키</strong>: 현재 설정된 파워 수치로 즉시 발사',

      guide_wpn_title: '포탄(무기) 종류별 상세 스펙',
      guide_wpn_sub: '포탄마다 비행 외형·사운드·폭발 반경·지형 파괴력이 다르게 설계되어 있습니다',
      th_wpn: '포탄 종류',
      th_ammo: '보유 탄수',
      th_shots: '발사 수',
      th_dmg: '기본 데미지',
      th_splash: '폭발 반경',
      th_crater: '지형 파괴',
      td_unlimited: '∞ (무제한)',
      td_1shot: '1발',
      td_2shots: '연속 2발',
      td_2cnt: '2회',
      td_1cnt: '1회',
      td_instant: '즉시 발동',
      td_nodmg: '0 (피해 없음)',
      td_heal: '+35 HP 회복',
      guide_wpn_note1: '<strong>💣 일반탄 & 🚀 더블샷</strong>: 일반탄은 탄수 제한 없는 표준 철갑탄이며, 더블샷은 연속 2발의 로켓탄을 발사해 명중 시 높은 누적 피해를 입힙니다.',
      guide_wpn_note2: '<strong>☢️ 고폭탄</strong>: 경기당 <strong>2발</strong> 지급되는 초강력 중량 탄두입니다. 넓은 폭발 반경(96px)과 거대한 크레이터(74px)를 생성합니다.',
      guide_wpn_note3: '<strong>💥 공중 5연발 산개 기술 (게임당 5회)</strong>: 일반탄·더블샷·고폭탄 비행 중 <strong>산개</strong> 버튼을 누르면 그 즉시 <strong>5발로 분리 낙하</strong>(1발당 파괴력 20%)하여 광범위 타격을 입힙니다.',
      guide_wpn_note4: '<strong>🌀 이동탄 & 🔧 수리키트</strong>: 이동탄은 탄착 지점으로 내 탱크를 순간이동시키며, 수리키트는 턴을 사용해 체력을 즉시 <strong>+35 회복</strong>합니다.',

      guide_tank_title: '탱크 종류별 상세 스펙',
      guide_tank_sub: '4종의 탱크는 고유한 외형과 체력·연료·화력 배율·지형 파괴 배율을 가집니다',
      gt_cannon_name: '캐논 (CANNON)',
      gt_cannon_sub: '밸런스 표준형 전차',
      gt_duke_name: '헤비듀크 (HEAVY DUKE)',
      gt_duke_sub: '강력한 화력형 중전차',
      gt_multi_name: '크레이터 (CRATER)',
      gt_multi_sub: '지형 파괴 특화 자주포',
      gt_laser_name: '스피드 (SPEED)',
      gt_laser_sub: '장거리 기동형 호버 전차',
      stat_maxhp: '최대 HP',
      stat_fuel: '이동 연료',
      stat_dmgmult: '화력 배율',
      stat_cratermult: '지형 파괴',
      stat_angle: '포신 각도',

      guide_matrix_title: '포탄 × 탱크별 HP 차감량 표',
      guide_matrix_sub: '발사한 탱크의 화력 배율(dmgMult)이 적용된 직격 시 실제 HP 차감 수치입니다',
      th_shooter: '발사 탱크 (화력 배율)',
      th_normal_hit: '💣 일반탄 직격',
      th_double_hit: '🚀 더블샷 (1발 / 2발 합산)',
      th_power_hit: '☢️ 고폭탄 직격',
      gf_direct_b: '🎯 직격 판정 (100% 피해)',
      gf_direct_p: '탱크 중심으로부터 약 <strong>14.3 px 이내</strong>에 탄착하면 위 표의 최대 HP 차감량이 100% 적용됩니다.',
      gf_splash_b: '💥 폭발 반경 스플래시 감쇠',
      gf_splash_p: '정통으로 맞지 않더라도 포탄별 <strong>폭발 반경(splashRadius)</strong> 안에 들어오면 거리에 비례해 피해량이 선형 감쇠하며, 폭발 반경 끝자락에 스치면 최대 데미지의 <strong>약 22% (최소 -4 HP 보장)</strong>가 차감됩니다.',
      gf_sink_b: '🌊 수장(낙사) 즉사 판정',
      gf_sink_p: '지형 파괴 크레이터로 인해 바닥이 무너져 탱크가 수면(WATER) 아래로 빠지면 남은 HP와 관계없이 <strong>즉시 격파(-999 HP)</strong>됩니다.',
      btn_guide_bottom_back: '◀ 메인 화면으로 돌아가기',

      // Dynamic JS Messages
      default_nick: '명사수',
      default_room_title: '{nick}의 탱크 클래시 방',
      ai_name_1: '알파포병',
      ai_name_2: '호크아이',
      ai_name_3: '아이언돔',
      local_player_fmt: '{n}P 플레이어',
      tier_names: {
        훈련병: '훈련병',
        일반병: '일반병',
        숙련병: '숙련병',
        정예병: '정예병',
        에이스: '에이스',
        마스터: '마스터',
        전설보스: '전설보스'
      },
      toast_boot_abnormal: '⚠️ 이전 게임 중 강제 종료(비정상 이탈)로 인해 1패가 추가되었습니다.',
      toast_mid_exit: '⚠️ 게임 도중 나가기를 선택하여 1패가 추가되었습니다.',
      toast_practice_start: '🎯 탱크 클래시 영점 사격 연습! ({theme}) — 바람과 거리를 계산해 표적을 맞히세요',
      toast_ai_start: '💣 [LV.{lv}/{maxLv} · {tier}{supply}] {n}인용 탱크 클래시 시작! [지형: {theme}]',
      toast_local_start: '💣 {n}인용 탱크 클래시 (Tank Clash) 시작! [지형: {theme}]',
      toast_supply_tag: ' · 🎁풀무장 보급',
      toast_multi_start: '🌐 {n}인용 온라인 탱크 클래시 (Tank Clash) 시작!',
      toast_local_turn: '{badge} {nick}님의 차례입니다!',
      toast_empty_ammo: '⚠️ 해당 특수 포탄/아이템을 모두 소진했습니다!',
      toast_timeout_fire: '⏰ 30초 제한시간 초과! 임의로 자동 발사합니다.',
      toast_timeout_other: '⏰ 30초 제한시간 초과로 자동 발사되었습니다.',
      toast_no_error: '오류가 발생했습니다.',
      toast_player_left: '🚪 {nick}님이 이탈하여 1패 처리되었습니다. 남은 인원으로 게임을 계속합니다!',
      toast_forfeit_win: '🏆 {nick}님이 게임 중 나가 1승을 획득했으며 대기실로 자동 이동했습니다!',
      toast_rematch_timeout: '⏰ 30초 안에 재대결을 선택하지 않아 대기실로 이동했습니다.',
      toast_rematch_exit: '🚪 {nick}님이 나가기를 선택하여 대기실로 자동 이동했습니다.',
      toast_inspect_dist: '🔭 {nick} (HP {hp}/{maxHp}) — 거리 약 {dx}m',
      alert_already_supplied: '이미 다음 전투 풀무장 보급(고폭탄+1 · 더블샷+1 · 수리+1 · HP+15)이 장착되어 있습니다!',

      hud_practice_turn: '영점 연습 · {score}점',
      hud_my_turn: '내 턴!',
      hud_other_turn: '{nick} 턴',
      hud_wind_calm: '무풍 0',
      hud_wind_title: '현재 풍향 및 풍속 (참가 탱크 모두 3턴마다 변경 · 바람 변경까지 {n}라운드 남음)',
      hud_role_me: '나',
      hud_role_enemy: '상대',
      hud_role_practice: '내 탱크',
      hud_turn_tag: '턴',
      hud_dead: '격파 💀',
      hud_score_unit: '{n}점',

      flt_heal: '+{n} HP 수리!',
      flt_splash: '💦 풍덩!',
      flt_sink: '🌊 수장 격파!',
      flt_kill: '💥 -{n} 격파!',
      flt_target_hit: '🎯 명중! +100점',
      flt_scatter_split: '💥 5연발 산개! (1/5 화력×5)',
      flt_scatter_hit: '🎯 산개 명중! +{n}점',

      lobby_status_playing_sm: '전투 {n}인',
      lobby_status_playing_lg: '전투중 ({n}인)',
      lobby_status_open_sm: '{n}/{max} 입장',
      lobby_status_open_lg: '입장가능 {n}/{max} ({n}인용 가능)',
      lobby_status_wait_sm: '{n}/{max} 대기',
      lobby_status_wait_lg: '대기중 {n}/{max}',
      lobby_btn_playing: '게임중',
      lobby_btn_full: '만원',
      lobby_btn_join: '참여 ▶',

      room_mode_ready_sm: '{n}인용 ({n}/4)',
      room_mode_ready_lg: '현재 {n}명 → {n}인용 게임',
      room_mode_wait_sm: '대기 ({n}/4)',
      room_mode_wait_lg: '유저 대기중 ({n}/4명)',
      room_host_badge: '👑 방장',
      room_me_tag: '(나)',
      room_wl_fmt: '{w}승 {l}패',
      room_empty_slot: '{n}P 빈 슬롯',
      room_empty_wait: '유저 참여 대기중...',
      room_start_need: '⏳ 최소 2명 이상 참여 시 시작 가능 (1/4명)',
      room_start_ok: '🚀 {n}인용 멀티게임 시작! ({n}/4명 참여중)',
      room_guest_wait: '⏳ 방장이 시작하면 {n}인용 대포 게임이 바로 시작됩니다! ({n}/4명)',
      room_notice_enter: '👋 {nick}님이 입장했습니다! (현재 {n}인용)',
      room_notice_leave: '🚪 {nick}님이 퇴장했습니다. (현재 {n}명)',
      err_room_playing: '이미 게임이 진행 중인 방입니다.',
      err_room_full: '방 인원(최대 4명)이 가득 찼습니다.',
      fallback_opponent: '상대방',
      fallback_host: '방장',
      fallback_user: '유저',

      modal_rematch_vote: '⚔️ 재대결 동의: {v} / {t}명',
      modal_rematch_timer: '⏱️ {n}초 남음',
      modal_rank_4th: '4위',
      modal_rank_meta: '격파 {k} · 딜량 {d}',
      modal_multi_win: '🏆 1위 최종 승리!',
      modal_multi_lose: '💔 패배 ({sub})',
      modal_multi_lose_winner: '{nick} 우승',
      modal_multi_lose_none: '아쉬운 결과',
      modal_multi_draw: '🤝 무승부!',
      modal_multi_sub: '30초 안에 재대결을 선택하면 바로 다음 경기가 시작됩니다.',
      modal_local_win: '🏆 {nick} 최종 승리!',
      modal_local_draw: '🤝 무승부!',
      modal_local_sub: '{n}인 로컬 교대 대전 종료',
      modal_ai_draw_title: '🤝 {lv}레벨 무승부!',
      modal_ai_draw_sub: '아쉽게 동시 파괴되었습니다. {lv}레벨을 다시 도전하거나 게임에서 나갈 수 있습니다.',
      modal_ai_retry_btn: '🔄 {lv}레벨 다시 하기',
      modal_ai_win_title: '🏆 {lv}레벨 클리어!',
      modal_ai_win_sub: 'AI {c}기를 격파했습니다! 다음 단계({nextLv}레벨 · {tier})로 진격하세요!',
      modal_ai_next_btn: '▶️ 다음 레벨 ({nextLv}레벨) 진격!',
      modal_ai_master_title: '👑 {maxLv}레벨 최종 제패!',
      modal_ai_master_sub: '축하합니다! 1레벨부터 {maxLv}레벨까지 모든 AI 전장을 완벽히 정복했습니다!',
      modal_ai_master_btn: '🔄 1레벨부터 다시 도전',
      modal_ai_lose_title: '💔 {lv}레벨 돌파 실패...',
      modal_ai_lose_sub: '{nick}에게 패배했습니다. {lv}레벨을 다시 하거나 게임에서 나갈 수 있습니다.',

      ad_badge_rewarded: 'AdMob 보상형 테스트',
      ad_badge_interstitial: 'AdMob 전면 테스트',
      ad_title_rewarded: '📺 Google AdMob 보상형 테스트 광고',
      ad_title_interstitial: '📺 Google AdMob 전면 테스트 광고',
      ad_kind_rewarded: '보상형 동영상 광고 (고폭탄+1 · 더블샷+1 · 수리+1 · HP+15)',
      ad_kind_interstitial: '전면 광고 (경기 종료 후 2판마다 노출)',
      ad_watching: '⏳ 광고 시청 중... ({s}s)',
      ad_left: '{s}초 남음',
      ad_done: '시청 완료',
      ad_close_rewarded: '🎁 보상 받고 닫기 ✕',
      ad_close_interstitial: '▶️ 광고 닫고 계속하기 ✕',

      ai_note_heal: '🔧 [Lv.{lv} {tier}] 긴급 수리 키트 사용!',
      ai_note_radar: '📡 [Lv.{lv} {tier}] 정밀 레이더 초탄 조준 ({dist}m)',
      ai_note_probe: '📡 [Lv.{lv} {tier}] 거리 {dist}m 초기 탐색 사격',
      ai_note_zero1: '🎯 [Lv.{lv} {tier}] 탄착 오차 분석 → 1차 영점 보정',
      ai_note_zero2: '🎯 [Lv.{lv} {tier}] 정밀 영점 수렴 중',
      ai_note_lock: '🔥 [Lv.{lv} {tier}] 영점 고정 완료! 정밀 포격',
      ai_note_scatter: ' · 💥산개({cnt}/5)'
    },

    en: {
      page_title: 'Tank Clash - 1–4P Turn-Based Artillery Game',
      brand_sub: 'TANK CLASH · 1~4P BATTLE',
      stat_win_lbl: 'W',
      stat_lose_lbl: 'L',
      stat_pill_title: 'Total Single & Multi Record',
      sound_toggle_title: 'Sound On / Off',
      lang_group_aria: 'Select Language',

      hero_title: 'Tank Clash',
      hero_desc: 'Calculate wind and terrain elevation to crush rivals with parabolic artillery!',
      nick_tag: '👤 Name',
      nick_placeholder: 'Nickname (e.g. Ace)',
      nick_warn: '⚠️ Please enter your nickname before starting!',
      rank_badge_title: 'Current Rank Badge',
      rank_badge_tooltip: 'Selected: Ch.{ch} · Lv.{lv} ({rank}) | Best: Ch.{maxCh} · Lv.{maxLv}',
      rank_badge_toast: '🎖️ Active: CH.{ch} · Lv.{lv} ({rank}) | Best: CH.{maxCh} · Lv.{maxLv} ({maxRank})',
      stage_select_lbl: 'Stage',
      stage_change_btn: 'Change',
      sp_modal_title: '🎯 Select Chapter & Stage',
      sp_best_fmt: 'Best Reached: CH.{maxCh} · Lv.{maxLv} ({maxRank})',
      sp_step1_lbl: '1. Select Chapter',
      sp_step2_lbl: '2. Select Stage (Lv.1–30)',
      sp_legend_elite: '🔥 Lv.15+ Elite AI',
      sp_ch1_tab: 'Chapter 1',
      sp_ch1_mode: '1 vs 1 AI',
      sp_ch2_tab: 'Chapter 2',
      sp_ch2_mode: '1 vs 2 AI',
      sp_ch3_tab: 'Chapter 3',
      sp_ch3_mode: '1 vs 3 AI',
      sp_ch_progress_fmt: 'Ch.{ch} Progress: {hi} / 30 · Tap any unlocked stage',
      sp_selected_toast: '🎯 Selected Ch.{ch} · Lv.{lv} ({rank})!',
      stage_opt_ch1: 'Chapter 1 · 1 vs 1 AI',
      stage_opt_ch2: 'Chapter 2 · 1 vs 2 AI',
      stage_opt_ch3: 'Chapter 3 · 1 vs 3 AI',
      stage_opt_item: 'Ch.{ch} · Lv.{lv} ({rank})',
      setup_camp_title_fmt: 'Chapter {ch} · Lv.{lv} ({rank})',
      setup_camp_sub_fmt: 'Best Reached: Ch.{maxCh} · Lv.{maxLv} ({maxRank})',
      setup_camp_sub_allclear: '👑 All Chapters (Ch.1–3 · Lv.30) Conquered!',
      toast_ch2_locked: '🔒 Clear Chapter 1 (Lv.30) to unlock Chapter 2 (1 vs 2)!',
      toast_ch3_locked: '🔒 Clear Chapter 2 (Lv.30) to unlock Chapter 3 (1 vs 3)!',
      toast_ai_start_ch: '⚔️ Ch.{ch} · Lv.{lv}/{maxLv} [{tier}]{supply} · You vs {aiN} AI ({theme})',
      modal_ai_win_sub_ch: 'Ch.{ch} ({c} AI) defeated! Next up: Lv.{nextLv} [{tier} · {rank}]!',
      modal_ai_win_sub_elite15: '🔥 Entering Ch.{ch} Lv.{nextLv} ({rank})! AI intelligence spikes sharply from here!',
      celeb_ch_badge: 'CHAPTER {ch} ALL CLEAR!',
      celeb_ch1_title: '🎉 Chapter 1 (Lv.30) Conquered!',
      celeb_ch1_desc: 'Congratulations! You defeated every 1v1 opponent and earned the Supreme Marshal rank!',
      celeb_ch1_unlock_pill: '🔓 Chapter 2 (1 vs 2 AI Co-op) Unlocked!',
      celeb_ch2_title: '🔥 Chapter 2 (Lv.30) Conquered!',
      celeb_ch2_desc: 'Incredible! You crushed 2-AI team ambushes all the way through Stage 30!',
      celeb_ch2_unlock_pill: '🔓 Final Frontier! Chapter 3 (1 vs 3 AI Co-op) Unlocked!',
      celeb_grand_badge: '👑 SUPREME GRAND CONQUEST · ALL 3 CHAPTERS CLEAR!',
      celeb_grand_title: '🏆 Living Legend! Chapter 3 Completely Conquered!',
      celeb_grand_desc: 'Unbelievable mastery! You overcame 3-AI crossfire and conquered all 90 stages across Chapters 1, 2 & 3!',
      celeb_grand_pill: '🌟 Mythic Rank [SUPREME MARSHAL · GRAND MASTER] Achieved!',
      celebration_btn_home: '🏠 Return to Main Menu',

      mode_single_title: 'Single Game (1–4P)',
      mode_single_desc: 'Chapters 1–3 (Lv.1–30) · Pass & Play · Practice',
      mode_single_arrow: 'Setup ▶',
      mode_multi_title: 'Multiplayer (2–4P)',
      mode_multi_desc: 'Online Rooms · Dynamic 2P / 3P / 4P Battles',
      mode_multi_arrow: 'Play ▶',
      mode_guide_title: 'Game Guide & Specs',
      mode_guide_desc: 'Controls · Shells & Tanks · Damage Matrix',
      mode_guide_arrow: 'View ▶',
      privacy_link: '🔒 Privacy Policy',

      btn_home_back: '◀ Home',
      single_setup_title: '🤖 Single Game Setup',
      setup_play_mode_lbl: 'Play Mode (Chapters 1–3 · Lv.1–30 Campaign)',
      tab_single_ai: '🤖 Campaign vs AI (Ch.1–3)',
      tab_single_local: '👥 Pass & Play (2–4P)',

      cnt_badge_2p: '2 Players',
      cnt_badge_3p: '3 Players',
      cnt_badge_4p: '4 Players',
      cnt_badge_1p: '1 Player',
      ch1_badge: 'CHAPTER 1 · 1:1',
      ch2_badge: 'CHAPTER 2 · 1:2',
      ch3_badge: 'CHAPTER 3 · 1:3',
      ai_1_title: 'Chapter 1 · 1 AI',
      ai_1_sub: 'Lv.1–30 (You vs 1 AI)',
      ai_2_title: 'Chapter 2 · 2 AI Team',
      ai_2_sub: '1v2 Battle · Clear Ch.1 to unlock',
      ai_2_sub_unlocked: '1v2 Team (Unlocked · Best Lv.{lv})',
      ai_3_title: 'Chapter 3 · 3 AI Team',
      ai_3_sub: '1v3 Final · Clear Ch.2 to unlock',
      ai_3_sub_unlocked: '1v3 Team (Unlocked · Best Lv.{lv})',
      ai_0_title: 'Target Practice',
      ai_0_sub: 'Solo zeroing practice',
      local_2_title: 'Local 2P',
      local_2_sub: '1P vs 2P Pass & Play',
      local_3_title: 'Local 3P',
      local_3_sub: '1P–3P Pass & Play',
      local_4_title: 'Local 4P',
      local_4_sub: '1P–4P Pass & Play',

      setup_tank_lbl: 'Select Your Tank',
      tank_cannon_name: 'Cannon',
      tank_cannon_desc: 'Balanced Standard',
      tank_duke_name: 'Heavy Duke',
      tank_duke_short: 'Duke',
      tank_duke_desc: 'High Firepower',
      tank_multi_name: 'Crater',
      tank_multi_desc: 'Terrain Breaker',
      tank_laser_name: 'Speed',
      tank_laser_desc: 'High Mobility',
      tank_sub_cannon: 'Balanced',
      tank_sub_duke: 'Heavy',
      tank_sub_multi: 'Crater',
      tank_sub_laser: 'Speed',

      setup_map_lbl: 'Battlefield Map (Random Terrain Every Match)',
      map_random: '🎲 Random',
      map_mountains: '🏔️ Alpine Peaks',
      map_canyon: '🏜️ Red Canyon',
      map_hills: '🌿 Green Hills',
      map_twinpeaks: '🌋 Twin Peaks',
      map_terrace: '🏛️ Stepped Mesa',
      map_short_random: '🎲 Random',
      map_short_mountains: '🏔️ Peaks',
      map_short_canyon: '🏜️ Canyon',
      map_short_hills: '🌿 Hills',
      map_short_twinpeaks: '🌋 Twins',
      map_short_terrace: '🏛️ Mesa',

      supply_single_title: '🎁 Pre-Battle Bonus Ammo & Armor Supply',
      supply_single_idle: 'Watch an ad to start next match with Heavy+1 · Double+1 · Repair+1 · Max HP+15!',
      supply_single_armed: 'Armed! Next battle starts with Heavy 3 · Double 3 · Repair 2 · +15 Max HP!',
      supply_btn_idle: '📺 Watch Ad for Supply',
      supply_btn_armed: '✅ Supply Equipped!',
      btn_start_single: '🚀 Launch Battle!',

      lobby_title: '🌐 Multi Lobby',
      ws_connecting: 'Connecting...',
      ws_online: 'Online',
      ws_offline: 'Offline',
      ws_disconnected: 'Disconnected',
      btn_refresh_title: 'Refresh Room List',
      room_title_placeholder: 'Room title (auto if blank)',
      btn_create_room: '＋ Create',
      lobby_guide_html: '💡 Matches start automatically scaled to players joined: <strong>2P</strong>, <strong>3P</strong>, or <strong>4P</strong>!',
      room_list_header: 'Active Rooms',
      empty_room_msg: 'No rooms available — tap [＋ Create] above to host a match!',

      btn_room_leave: '◀ Leave',
      room_default_title: 'Tank Clash Room',
      room_tank_lbl: 'Select Tank',
      room_map_lbl: 'Map',
      room_map_host: '(Host Choice)',
      room_map_host_edit: '(Host Editable)',
      room_map_host_only: '(Host Only)',
      stamp_1_btn: '👋 Hi!',
      stamp_1_msg: '👋 Hello everyone!',
      stamp_2_btn: '🚀 Ready!',
      stamp_2_msg: '🚀 Let’s start!',
      stamp_3_btn: '⏳ Wait',
      stamp_3_msg: '⏳ Wait for 1 more player',
      stamp_4_btn: '🔥 Let’s Go!',
      stamp_4_msg: '🔥 Have fun!',
      supply_room_title: '🎁 Bonus Ammo & Armor',
      supply_room_idle: 'Heavy+1 · Double+1 · Repair+1 · HP+15',
      supply_room_armed: 'Bonus supply active for next match!',
      supply_room_btn_idle: '📺 Ad Supply',
      supply_room_btn_armed: '✅ Equipped',
      guest_wait_default: '⏳ Waiting for the host to start the match...',

      btn_battle_exit: '◀ Exit',
      minimap_title: 'Tap or drag minimap to pan camera',
      btn_focus: '🎯 Focus',
      btn_focus_title: 'Center camera on active tank',
      btn_battle_sound_title: 'Sound',
      btn_recenter: '🎯 Back to Active Tank',
      turn_cd_wrap_title: 'Auto-fires randomly if not fired within 30s',
      turn_cd_label: 'Turn Limit (30s)',
      turn_cd_urgent: '🚨 Auto-Fire Soon!',
      turn_cd_enemy: 'Opponent Turn Timer',

      wpn_normal: 'Normal',
      wpn_double: 'Double',
      wpn_power: 'Heavy',
      wpn_teleport: 'Warp',
      wpn_heal: 'Heal',
      pc_key_hint: 'PC: Arrows (Move/Angle) · Space (Charge Power) · Drag (Pan)',
      ctrl_move: 'MOVE',
      facing_right: 'R ▶',
      facing_left: '◀ L',
      fuel_title: 'Remaining fuel this turn',
      ctrl_angle: 'ANGLE',
      btn_scatter: 'SPLIT',
      btn_scatter_title: 'Tap mid-air while Normal/Double/Heavy shell flies to split into 5 sub-shells (20% dmg each · 5 uses/match)',
      scatter_cnt_fmt: '{n}/{max}',
      ctrl_power: 'POWER',
      power_track_title: 'Drag bar to adjust power (Orange mark = previous power)',
      btn_fire: 'FIRE!',
      btn_heal_fire: 'HEAL!',

      web_ad_txt: 'Tank Clash · Supported by Google AdMob',
      web_ad_privacy: 'Privacy Policy',

      modal_rematch_hint: 'Starts if all vote Rematch · Returns to Lobby after 30s or if anyone exits',
      modal_reward_idle: '📺 Watch Ad for Full Supply (+Heavy, Double, Repair, HP+15) & Play!',
      modal_reward_armed: '✅ Full Supply Armed! (+Heavy, Double, Repair, HP+15)',
      modal_btn_rematch_single: '🔄 Play Again',
      modal_btn_rematch_multi: '🔄 Rematch',
      modal_btn_rematch_waiting: '⏳ Waiting...',
      modal_btn_lobby: '🌐 Lobby',
      modal_btn_exit_single: '🚪 Exit',
      modal_btn_exit_multi: '🏠 Menu',

      guide_bar_title: '📖 Tank Clash Guide & Specs',
      guide_intro_title: 'About Tank Clash',
      guide_intro_sub: '1–4P turn-based artillery battle calculating wind & terrain slopes',
      guide_feat1_t: '📐 Live Ballistics & Wind Physics',
      guide_feat1_p: 'Gravity and wind (0–15 Left/Right, changing every 3 full rounds) dynamically curve every shell trajectory.',
      guide_feat2_t: '🌋 Destructible Terrain & Water KO',
      guide_feat2_p: 'Explosions carve deep craters. Any tank dropping below WATER level is eliminated instantly regardless of HP.',
      guide_feat3_t: '🤖 Zeroing-In AI Mode (1–4P)',
      guide_feat3_p: 'Battle 1–3 AI bots across 30 progressive levels, play 2–4P Pass & Play, or train solo in Target Practice.',
      guide_feat4_t: '🌐 Real-Time Online Multi (2–4P)',
      guide_feat4_p: 'Create or join rooms with automatic 2P, 3P, or 4P rules and post-match rematch voting.',

      guide_how_title: 'How to Play & Controls',
      guide_how_sub: 'Complete your move and shot within the 30-second turn timer',
      guide_step1_t: 'Move Tank & Aim Direction (◀ / ▶)',
      guide_step1_p: 'Use fuel (⛽) refilled each turn to climb ridges or take cover and face left/right.',
      guide_step2_t: 'Cannon Angle (▲ / ▼) & Mid-Air Split (💥)',
      guide_step2_p: 'Adjust angle, fire, then tap <strong>💥 SPLIT</strong> mid-flight on Normal/Double/Heavy shells to split into 5 falling bombs (20% power each · 5 uses per match).',
      guide_step3_t: 'Select Shell & Scout Battlefield',
      guide_step3_p: 'Pick a weapon below. Drag the battlefield or tap <strong>top HP cards / minimap</strong> to check enemy distance.',
      guide_step4_t: 'Adjust Power & Fire Within 30s (🔥 FIRE!)',
      guide_step4_p: 'Set power (10–100) before the 30s bar runs out or it auto-fires randomly. The orange tick shows your last power.',
      guide_ctrl_mobile_t: '📱 Touch / Mouse Controls',
      guide_ctrl_mobile_li1: '<strong>Move / Angle / Power</strong>: Tap or hold buttons, or drag the Power gauge directly',
      guide_ctrl_mobile_li2: '<strong>Pan Camera</strong>: Drag anywhere on the sky/terrain or scrub the minimap',
      guide_ctrl_mobile_li3: '<strong>Inspect Rivals</strong>: Tap any player card at the top to pan camera & view distance',
      guide_ctrl_pc_t: '⌨️ PC Keyboard Shortcuts',
      guide_ctrl_pc_li1: '<strong>← / → Arrows</strong>: Move tank left/right and change facing',
      guide_ctrl_pc_li2: '<strong>↑ / ↓ Arrows</strong>: Raise / lower cannon barrel angle',
      guide_ctrl_pc_li3: '<strong>Hold Spacebar</strong>: Charge power bar and release to fire',
      guide_ctrl_pc_li4: '<strong>Enter Key</strong>: Fire immediately at current power',

      guide_wpn_title: 'Shell & Weapon Specifications',
      guide_wpn_sub: 'Each shell features unique visuals, sound, blast radius, and crater size',
      th_wpn: 'Shell Type',
      th_ammo: 'Ammo',
      th_shots: 'Projectiles',
      th_dmg: 'Base Dmg',
      th_splash: 'Blast Radius',
      th_crater: 'Crater Size',
      td_unlimited: '∞ (Unlimited)',
      td_1shot: '1 shell',
      td_2shots: '2 rapid shells',
      td_2cnt: '2 uses',
      td_1cnt: '1 use',
      td_instant: 'Instant',
      td_nodmg: '0 (No damage)',
      td_heal: '+35 HP Heal',
      guide_wpn_note1: '<strong>💣 Normal & 🚀 Double</strong>: Unlimited standard shells vs twin supersonic rockets dealing higher combined damage.',
      guide_wpn_note2: '<strong>☢️ Heavy Bomb</strong>: 2 per match. Massive 96px blast radius and deep 74px terrain crater.',
      guide_wpn_note3: '<strong>💥 Mid-Air 5-Way Split (5/match)</strong>: Tap SPLIT while Normal, Double, or Heavy flies to drop 5 sub-shells (20% power each) over wide terrain.',
      guide_wpn_note4: '<strong>🌀 Warp & 🔧 Repair Kit</strong>: Warp teleports your tank to impact point; Repair restores +35 HP immediately.',

      guide_tank_title: 'Tank Class Specifications',
      guide_tank_sub: '4 distinct tanks with unique HP, fuel, damage multiplier, and crater power',
      gt_cannon_name: 'CANNON',
      gt_cannon_sub: 'Balanced All-Rounder',
      gt_duke_name: 'HEAVY DUKE',
      gt_duke_sub: 'Heavy Siege Tank',
      gt_multi_name: 'CRATER',
      gt_multi_sub: 'Terrain Destroyer',
      gt_laser_name: 'SPEED',
      gt_laser_sub: 'High-Mobility Hover Tank',
      stat_maxhp: 'Max HP',
      stat_fuel: 'Fuel',
      stat_dmgmult: 'Damage',
      stat_cratermult: 'Crater',
      stat_angle: 'Angle',

      guide_matrix_title: 'Damage Matrix (Direct Hit)',
      guide_matrix_sub: 'Exact HP damage on direct hit after each tank damage multiplier (dmgMult)',
      th_shooter: 'Tank (Multiplier)',
      th_normal_hit: '💣 Normal',
      th_double_hit: '🚀 Double (1 / Both)',
      th_power_hit: '☢️ Heavy Bomb',
      gf_direct_b: '🎯 Direct Hit (100% Damage)',
      gf_direct_p: 'Impacting within <strong>14.3 px</strong> of tank center deals 100% of the damage listed above.',
      gf_splash_b: '💥 Splash Falloff',
      gf_splash_p: 'Targets inside <strong>splashRadius</strong> take linear falloff damage down to <strong>~22% (min -4 HP)</strong> at the edge.',
      gf_sink_b: '🌊 Water Pit Instant KO',
      gf_sink_p: 'If terrain collapses under a tank and drops it below WATER level, it is <strong>eliminated instantly (-999 HP)</strong>.',
      btn_guide_bottom_back: '◀ Return to Main Menu',

      // Dynamic JS Messages
      default_nick: 'Ace',
      default_room_title: "{nick}'s Tank Clash Room",
      ai_name_1: 'AlphaBot',
      ai_name_2: 'Hawkeye',
      ai_name_3: 'IronDome',
      local_player_fmt: 'Player {n}',
      tier_names: {
        훈련병: 'Recruit',
        일반병: 'Private',
        숙련병: 'Veteran',
        정예병: 'Elite',
        에이스: 'Ace',
        마스터: 'Master',
        전설보스: 'Legend'
      },
      toast_boot_abnormal: '⚠️ +1 Loss recorded because the previous match closed abnormally.',
      toast_mid_exit: '⚠️ +1 Loss recorded for leaving mid-match.',
      toast_practice_start: '🎯 Target Practice ({theme}) — Calculate wind & distance to hit targets!',
      toast_ai_start: '💣 [LV.{lv}/{maxLv} · {tier}{supply}] {n}P Battle Start! [Map: {theme}]',
      toast_local_start: '💣 {n}P Tank Clash Start! [Map: {theme}]',
      toast_supply_tag: ' · 🎁Full Supply',
      toast_multi_start: '🌐 {n}P Online Tank Clash Started!',
      toast_local_turn: "{badge} {nick}'s Turn!",
      toast_empty_ammo: '⚠️ Out of this special shell!',
      toast_timeout_fire: '⏰ 30s time limit reached! Auto-firing randomly.',
      toast_timeout_other: '⏰ Turn timed out (30s) — auto-fired randomly.',
      toast_no_error: 'An error occurred.',
      toast_player_left: '🚪 {nick} left (+1 Loss). Battle continues with remaining players!',
      toast_forfeit_win: '🏆 {nick} left mid-game! +1 Win awarded — returning to Lobby.',
      toast_rematch_timeout: '⏰ Rematch timed out (30s) — returned to Lobby.',
      toast_rematch_exit: '🚪 {nick} exited — returned to Lobby.',
      toast_inspect_dist: '🔭 {nick} (HP {hp}/{maxHp}) — Distance ~{dx}m',
      alert_already_supplied: 'Full bonus supply (Heavy+1, Double+1, Repair+1, HP+15) is already armed!',

      hud_practice_turn: 'Practice · {score} pts',
      hud_my_turn: 'Your Turn!',
      hud_other_turn: "{nick}'s Turn",
      hud_wind_calm: 'Calm 0',
      hud_wind_title: 'Wind Speed (Changes every 3 rounds · {n} rounds left)',
      hud_role_me: 'YOU',
      hud_role_enemy: 'FOE',
      hud_role_practice: 'YOU',
      hud_turn_tag: 'TURN',
      hud_dead: 'KO 💀',
      hud_score_unit: '{n} pts',

      flt_heal: '+{n} HP Repair!',
      flt_splash: '💦 Splash!',
      flt_sink: '🌊 Sunk KO!',
      flt_kill: '💥 -{n} KO!',
      flt_target_hit: '🎯 Hit! +100 pts',
      flt_scatter_split: '💥 5-Way Split! (20%×5)',
      flt_scatter_hit: '🎯 Split Hit! +{n} pts',

      lobby_status_playing_sm: 'Live {n}P',
      lobby_status_playing_lg: 'In Match ({n}P)',
      lobby_status_open_sm: '{n}/{max} Open',
      lobby_status_open_lg: 'Open {n}/{max} ({n}P Ready)',
      lobby_status_wait_sm: '{n}/{max} Wait',
      lobby_status_wait_lg: 'Waiting {n}/{max}',
      lobby_btn_playing: 'Playing',
      lobby_btn_full: 'Full',
      lobby_btn_join: 'Join ▶',

      room_mode_ready_sm: '{n}P ({n}/4)',
      room_mode_ready_lg: '{n} Players → {n}P Match',
      room_mode_wait_sm: 'Wait ({n}/4)',
      room_mode_wait_lg: 'Waiting ({n}/4)',
      room_host_badge: '👑 Host',
      room_me_tag: '(You)',
      room_wl_fmt: '{w}W {l}L',
      room_empty_slot: '{n}P Empty Slot',
      room_empty_wait: 'Waiting for player...',
      room_start_need: '⏳ Need at least 2 players to start (1/4)',
      room_start_ok: '🚀 Start {n}P Online Match! ({n}/4)',
      room_guest_wait: '⏳ Waiting for host to start {n}P match! ({n}/4)',
      room_notice_enter: '👋 {nick} joined! ({n}P now)',
      room_notice_leave: '🚪 {nick} left. ({n} remaining)',
      err_room_playing: 'Match already in progress.',
      err_room_full: 'Room is full (max 4 players).',
      fallback_opponent: 'Opponent',
      fallback_host: 'Host',
      fallback_user: 'Player',

      modal_rematch_vote: '⚔️ Rematch Votes: {v} / {t}',
      modal_rematch_timer: '⏱️ {n}s left',
      modal_rank_4th: '4th',
      modal_rank_meta: 'KO {k} · DMG {d}',
      modal_multi_win: '🏆 #1 Victory!',
      modal_multi_lose: '💔 Defeat ({sub})',
      modal_multi_lose_winner: '{nick} won',
      modal_multi_lose_none: 'Tough loss',
      modal_multi_draw: '🤝 Draw!',
      modal_multi_sub: 'Vote Rematch within 30s to start next round immediately.',
      modal_local_win: '🏆 {nick} Wins!',
      modal_local_draw: '🤝 Draw!',
      modal_local_sub: '{n}P Pass & Play Finished',
      modal_ai_draw_title: '🤝 Level {lv} Draw!',
      modal_ai_draw_sub: 'Simultaneous KO! Retry Level {lv} or exit to menu.',
      modal_ai_retry_btn: '🔄 Retry Level {lv}',
      modal_ai_win_title: '🏆 Level {lv} Clear!',
      modal_ai_win_sub: 'Defeated {c} AI! Advance to Level {nextLv} ({tier})!',
      modal_ai_next_btn: '▶️ Next: Level {nextLv}!',
      modal_ai_master_title: '👑 Level {maxLv} Master!',
      modal_ai_master_sub: 'Congratulations! You conquered all AI stages from Lv.1 to Lv.{maxLv}!',
      modal_ai_master_btn: '🔄 Restart from Lv.1',
      modal_ai_lose_title: '💔 Level {lv} Failed...',
      modal_ai_lose_sub: 'Defeated by {nick}. Retry Level {lv} or exit.',

      ad_badge_rewarded: 'AdMob Rewarded Test',
      ad_badge_interstitial: 'AdMob Interstitial Test',
      ad_title_rewarded: '📺 Google AdMob Rewarded Test Ad',
      ad_title_interstitial: '📺 Google AdMob Interstitial Test Ad',
      ad_kind_rewarded: 'Rewarded Video Ad (Heavy+1 · Double+1 · Repair+1 · HP+15)',
      ad_kind_interstitial: 'Interstitial Ad (Every 2 completed matches)',
      ad_watching: '⏳ Watching ad... ({s}s)',
      ad_left: '{s}s left',
      ad_done: 'Completed',
      ad_close_rewarded: '🎁 Claim Reward ✕',
      ad_close_interstitial: '▶️ Close Ad ✕',

      ai_note_heal: '🔧 [Lv.{lv} {tier}] Emergency Repair Kit!',
      ai_note_radar: '📡 [Lv.{lv} {tier}] Precision Radar Lock ({dist}m)',
      ai_note_probe: '📡 [Lv.{lv} {tier}] Ranging Shot ({dist}m)',
      ai_note_zero1: '🎯 [Lv.{lv} {tier}] Adjusting Zero (+Correction)',
      ai_note_zero2: '🎯 [Lv.{lv} {tier}] Narrowing Target Lock',
      ai_note_lock: '🔥 [Lv.{lv} {tier}] Target Locked! Precision Fire',
      ai_note_scatter: ' · 💥Split({cnt}/5)'
    },

    es: {
      page_title: 'Tank Clash - Juego de Artillería 1–4J',
      brand_sub: 'TANK CLASH · 1~4J BATALLA',
      stat_win_lbl: 'G',
      stat_lose_lbl: 'P',
      stat_pill_title: 'Historial Total (Solo y Multi)',
      sound_toggle_title: 'Activar / Silenciar Sonido',
      lang_group_aria: 'Seleccionar Idioma',

      hero_title: 'Tank Clash',
      hero_desc: '¡Calcula el viento y el terreno para destruir rivales con artillería parabólica!',
      nick_tag: '👤 Apodo',
      nick_placeholder: 'Tu apodo (ej. Artillero)',
      nick_warn: '⚠️ ¡Ingresa tu apodo antes de empezar!',
      rank_badge_title: 'Insignia de Rango',
      rank_badge_tooltip: 'Actual: Cap.{ch} · Nv.{lv} ({rank}) | Récord: Cap.{maxCh} · Nv.{maxLv}',
      rank_badge_toast: '🎖️ Actual: CAP.{ch} · Nv.{lv} ({rank}) | Récord: CAP.{maxCh} · Nv.{maxLv} ({maxRank})',
      stage_select_lbl: 'Nivel',
      stage_change_btn: 'Cambiar',
      sp_modal_title: '🎯 Elegir Capítulo y Nivel',
      sp_best_fmt: 'Máximo: CAP.{maxCh} · Nv.{maxLv} ({maxRank})',
      sp_step1_lbl: '1. Elegir Capítulo',
      sp_step2_lbl: '2. Elegir Nivel (Nv.1–30)',
      sp_legend_elite: '🔥 Nv.15+ IA Élite',
      sp_ch1_tab: 'Capítulo 1',
      sp_ch1_mode: '1 vs 1 IA',
      sp_ch2_tab: 'Capítulo 2',
      sp_ch2_mode: '1 vs 2 IA',
      sp_ch3_tab: 'Capítulo 3',
      sp_ch3_mode: '1 vs 3 IA',
      sp_ch_progress_fmt: 'Avance Cap.{ch}: {hi} / 30 · Pulsa un nivel desbloqueado',
      sp_selected_toast: '🎯 Seleccionado: Cap.{ch} · Nv.{lv} ({rank})',
      stage_opt_ch1: 'Capítulo 1 · 1 vs 1 IA',
      stage_opt_ch2: 'Capítulo 2 · 1 vs 2 IA',
      stage_opt_ch3: 'Capítulo 3 · 1 vs 3 IA',
      stage_opt_item: 'Cap.{ch} · Nv.{lv} ({rank})',
      setup_camp_title_fmt: 'Capítulo {ch} · Nv.{lv} ({rank})',
      setup_camp_sub_fmt: 'Máximo alcanzado: Cap.{maxCh} · Nv.{maxLv} ({maxRank})',
      setup_camp_sub_allclear: '👑 ¡Todos los capítulos (Cap.1–3 · Nv.30) conquistados!',
      toast_ch2_locked: '🔒 ¡Completa el Capítulo 1 (Nv.30) para desbloquear el Capítulo 2 (1 vs 2)!',
      toast_ch3_locked: '🔒 ¡Completa el Capítulo 2 (Nv.30) para desbloquear el Capítulo 3 (1 vs 3)!',
      toast_ai_start_ch: '⚔️ Cap.{ch} · Nv.{lv}/{maxLv} [{tier}]{supply} · Tú vs {aiN} IA ({theme})',
      modal_ai_win_sub_ch: '¡Cap.{ch} ({c} IA) superado! Siguiente: Nv.{nextLv} [{tier} · {rank}]',
      modal_ai_win_sub_elite15: '🔥 ¡Nivel {nextLv} ({rank}) del Cap.{ch}! ¡La IA ahora es mucho más fuerte!',
      celeb_ch_badge: '¡CAPÍTULO {ch} COMPLETADO!',
      celeb_ch1_title: '🎉 ¡Capítulo 1 (Nv.30) Conquistado!',
      celeb_ch1_desc: '¡Felicidades! Derrotaste todos los duelos 1v1 y alcanzaste el rango supremo de Mariscal.',
      celeb_ch1_unlock_pill: '🔓 ¡Capítulo 2 (1 vs 2 IA en equipo) Desbloqueado!',
      celeb_ch2_title: '🔥 ¡Capítulo 2 (Nv.30) Conquistado!',
      celeb_ch2_desc: '¡Impresionante! Superaste las emboscadas de 2 IA hasta dominar el Nivel 30.',
      celeb_ch2_unlock_pill: '🔓 ¡Reto Final! Capítulo 3 (1 vs 3 IA) Desbloqueado!',
      celeb_grand_badge: '👑 GRAN CONQUISTA SUPREMA · ¡LOS 3 CAPÍTULOS COMPLETADOS!',
      celeb_grand_title: '🏆 ¡Leyenda Viva! ¡Capítulo 3 Conquistado!',
      celeb_grand_desc: '¡Maestría absoluta! Venciste a 3 IA al mismo tiempo y conquistaste los 90 niveles de los Capítulos 1, 2 y 3.',
      celeb_grand_pill: '🌟 ¡Rango Mítico [MARISCAL SUPREMO · GRAN MAESTRO] Logrado!',
      celebration_btn_home: '🏠 Volver al Menú Principal',

      mode_single_title: 'Modo Solo (1–4J)',
      mode_single_desc: 'Capítulos 1–3 (Nv.1–30) · Mismo Disp. · Práctica',
      mode_single_arrow: 'Config ▶',
      mode_multi_title: 'Multijugador (2–4J)',
      mode_multi_desc: 'Salas Online · Batallas dinámicas de 2, 3 o 4J',
      mode_multi_arrow: 'Entrar ▶',
      mode_guide_title: 'Guía y Especificaciones',
      mode_guide_desc: 'Controles · Proyectiles · Tabla de Daño',
      mode_guide_arrow: 'Ver ▶',
      privacy_link: '🔒 Política de Privacidad',

      btn_home_back: '◀ Inicio',
      single_setup_title: '🤖 Configurar Modo Solo',
      setup_play_mode_lbl: 'Modo de Juego (Campaña Cap.1–3 · Nv.1–30)',
      tab_single_ai: '🤖 Campaña IA (Cap.1–3)',
      tab_single_local: '👥 Mismo Disp. (2–4J)',

      cnt_badge_2p: '2 Jug.',
      cnt_badge_3p: '3 Jug.',
      cnt_badge_4p: '4 Jug.',
      cnt_badge_1p: '1 Jug.',
      ch1_badge: 'CAPÍTULO 1 · 1:1',
      ch2_badge: 'CAPÍTULO 2 · 1:2',
      ch3_badge: 'CAPÍTULO 3 · 1:3',
      ai_1_title: 'Capítulo 1 · 1 IA',
      ai_1_sub: 'Nv.1–30 (Tú vs 1 IA)',
      ai_2_title: 'Capítulo 2 · 2 IA',
      ai_2_sub: '1 vs 2 · Completa Cap.1',
      ai_2_sub_unlocked: '1 vs 2 (Desbloqueado · Nv.{lv})',
      ai_3_title: 'Capítulo 3 · 3 IA',
      ai_3_sub: '1 vs 3 · Completa Cap.2',
      ai_3_sub_unlocked: '1 vs 3 (Desbloqueado · Nv.{lv})',
      ai_0_title: 'Práctica de Tiro',
      ai_0_sub: 'Entrenamiento sin IA',
      local_2_title: 'Local 2J',
      local_2_sub: '1J vs 2J por turnos',
      local_3_title: 'Local 3J',
      local_3_sub: '1J–3J por turnos',
      local_4_title: 'Local 4J',
      local_4_sub: '1J–4J por turnos',

      setup_tank_lbl: 'Elige tu Tanque',
      tank_cannon_name: 'Cañón',
      tank_cannon_desc: 'Estándar Equilibrado',
      tank_duke_name: 'Duque Pesado',
      tank_duke_short: 'Duque',
      tank_duke_desc: 'Potencia de Fuego',
      tank_multi_name: 'Cráter',
      tank_multi_desc: 'Destructor Terreno',
      tank_laser_name: 'Velocidad',
      tank_laser_desc: 'Alta Movilidad',
      tank_sub_cannon: 'Equilibrado',
      tank_sub_duke: 'Pesado',
      tank_sub_multi: 'Cráter',
      tank_sub_laser: 'Veloz',

      setup_map_lbl: 'Terreno (Generado Aleatoriamente)',
      map_random: '🎲 Aleatorio',
      map_mountains: '🏔️ Cumbres Nevadas',
      map_canyon: '🏜️ Gran Cañón Rojo',
      map_hills: '🌿 Colinas Verdes',
      map_twinpeaks: '🌋 Picos Gemelos',
      map_terrace: '🏛️ Meseta Escalonada',
      map_short_random: '🎲 Azar',
      map_short_mountains: '🏔️ Cumbres',
      map_short_canyon: '🏜️ Cañón',
      map_short_hills: '🌿 Colinas',
      map_short_twinpeaks: '🌋 Gemelos',
      map_short_terrace: '🏛️ Meseta',

      supply_single_title: '🎁 Suministro Especial y Blindaje',
      supply_single_idle: '¡Mira un anuncio para iniciar con Mega+1 · Doble+1 · Cura+1 · HP Máx+15!',
      supply_single_armed: '¡Listo! Empezarás con Mega 3 · Doble 3 · Cura 2 · +15 HP Máx.',
      supply_btn_idle: '📺 Ver Anuncio',
      supply_btn_armed: '✅ ¡Suministro Listo!',
      btn_start_single: '🚀 ¡Iniciar Batalla!',

      lobby_title: '🌐 Sala Multijugador',
      ws_connecting: 'Conectando...',
      ws_online: 'En línea',
      ws_offline: 'Desconectado',
      ws_disconnected: 'Sin conexión',
      btn_refresh_title: 'Actualizar Lista',
      room_title_placeholder: 'Nombre de sala (auto si vacío)',
      btn_create_room: '＋ Crear',
      lobby_guide_html: '💡 ¡La partida se adapta automáticamente a los jugadores unidos: <strong>2J</strong>, <strong>3J</strong> o <strong>4J</strong>!',
      room_list_header: 'Salas Activas',
      empty_room_msg: 'No hay salas activas — ¡pulsa [＋ Crear] arriba para empezar!',

      btn_room_leave: '◀ Salir',
      room_default_title: 'Sala Tank Clash',
      room_tank_lbl: 'Cambiar Tanque',
      room_map_lbl: 'Mapa',
      room_map_host: '(Anfitrión)',
      room_map_host_edit: '(Anfitrión elige)',
      room_map_host_only: '(Solo Anfitrión)',
      stamp_1_btn: '👋 ¡Hola!',
      stamp_1_msg: '👋 ¡Hola a todos!',
      stamp_2_btn: '🚀 ¡Listo!',
      stamp_2_msg: '🚀 ¡Empecemos ya!',
      stamp_3_btn: '⏳ Espera',
      stamp_3_msg: '⏳ Esperemos a 1 más',
      stamp_4_btn: '🔥 ¡Vamos!',
      stamp_4_msg: '🔥 ¡Buena suerte!',
      supply_room_title: '🎁 Munición Especial y HP',
      supply_room_idle: 'Mega+1 · Doble+1 · Cura+1 · HP+15',
      supply_room_armed: '¡Suministro armado para la partida!',
      supply_room_btn_idle: '📺 Anuncio',
      supply_room_btn_armed: '✅ Armado',
      guest_wait_default: '⏳ Esperando a que el anfitrión inicie la partida...',

      btn_battle_exit: '◀ Salir',
      minimap_title: 'Toca o arrastra el minimapa para mover la cámara',
      btn_focus: '🎯 Enfocar',
      btn_focus_title: 'Centrar cámara en el tanque activo',
      btn_battle_sound_title: 'Sonido',
      btn_recenter: '🎯 Volver al Tanque',
      turn_cd_wrap_title: 'Dispara al azar automáticamente tras 30s sin disparar',
      turn_cd_label: 'Tiempo (30s)',
      turn_cd_urgent: '🚨 ¡Auto-Disparo!',
      turn_cd_enemy: 'Tiempo del Rival',

      wpn_normal: 'Normal',
      wpn_double: 'Doble',
      wpn_power: 'Mega',
      wpn_teleport: 'Tele',
      wpn_heal: 'Cura',
      pc_key_hint: 'PC: Flechas (Mover/Ángulo) · Espacio (Potencia) · Arrastrar (Cámara)',
      ctrl_move: 'MOVER',
      facing_right: 'D ▶',
      facing_left: '◀ I',
      fuel_title: 'Combustible restante del turno',
      ctrl_angle: 'ÁNGULO',
      btn_scatter: 'DIVIDIR',
      btn_scatter_title: 'Pulsa en vuelo (Normal/Doble/Mega) para dividir en 5 bombas (20% daño c/u · máx. 5/partida)',
      scatter_cnt_fmt: '{n}/{max}',
      ctrl_power: 'POTENCIA',
      power_track_title: 'Arrastra para ajustar potencia (Marca naranja = último tiro)',
      btn_fire: '¡FUEGO!',
      btn_heal_fire: '¡CURAR!',

      web_ad_txt: 'Tank Clash · Juego con soporte Google AdMob',
      web_ad_privacy: 'Privacidad',

      modal_rematch_hint: 'Inicia si todos votan Revancha · Regresa a Sala en 30s o si alguien sale',
      modal_reward_idle: '📺 ¡Ver anuncio para Suministro Completo (+Mega, Doble, Cura, HP+15)!',
      modal_reward_armed: '✅ ¡Suministro Completo Armado! (+Mega, Doble, Cura, HP+15)',
      modal_btn_rematch_single: '🔄 Jugar Otra Vez',
      modal_btn_rematch_multi: '🔄 Revancha',
      modal_btn_rematch_waiting: '⏳ Esperando...',
      modal_btn_lobby: '🌐 Sala',
      modal_btn_exit_single: '🚪 Salir',
      modal_btn_exit_multi: '🏠 Inicio',

      guide_bar_title: '📖 Guía y Especificaciones de Tank Clash',
      guide_intro_title: 'Acerca de Tank Clash',
      guide_intro_sub: 'Juego de artillería por turnos 1–4J con física real de viento y terreno',
      guide_feat1_t: '📐 Balística y Viento en Tiempo Real',
      guide_feat1_p: 'La gravedad y el viento (0–15 Izq/Der, cambia cada 3 rondas completas) curvan cada proyectil.',
      guide_feat2_t: '🌋 Terreno Destructible y Caída al Agua',
      guide_feat2_p: 'Las explosiones abren cráteres profundos. Si un tanque cae bajo el nivel del agua (WATER), queda eliminado al instante.',
      guide_feat3_t: '🤖 Modo Solo vs IA Adaptativa (1–4J)',
      guide_feat3_p: 'Enfrenta 1–3 IAs en 30 niveles, juega en un mismo dispositivo (2–4J) o practica tu puntería.',
      guide_feat4_t: '🌐 Multijugador Online (2–4J)',
      guide_feat4_p: 'Crea o únete a salas online de 2, 3 o 4 jugadores con votación de revancha de 30 segundos.',

      guide_how_title: 'Cómo Jugar y Controles',
      guide_how_sub: 'Completa tu movimiento y disparo antes de que acaben los 30 segundos',
      guide_step1_t: 'Mover Tanque y Dirección (◀ / ▶)',
      guide_step1_p: 'Usa el combustible (⛽) recargado cada turno para escalar o cubrirte y apuntar a izquierda/derecha.',
      guide_step2_t: 'Ángulo (▲ / ▼) y División Aérea (💥)',
      guide_step2_p: 'Dispara y pulsa <strong>💥 DIVIDIR</strong> en pleno vuelo (Normal/Doble/Mega) para dividir el tiro en 5 bombas (20% daño c/u · 5 usos/partida).',
      guide_step3_t: 'Elegir Munición y Explorar Mapa',
      guide_step3_p: 'Elige proyectil abajo. Arrastra el mapa o toca las <strong>tarjetas HP superiores / minimapa</strong> para medir distancias.',
      guide_step4_t: 'Potencia y Disparo en 30s (🔥 ¡FUEGO!)',
      guide_step4_p: 'Ajusta la potencia (10–100) antes de 30s o disparará al azar. La marca naranja indica tu tiro anterior.',
      guide_ctrl_mobile_t: '📱 Controles Táctiles / Ratón',
      guide_ctrl_mobile_li1: '<strong>Mover / Ángulo / Potencia</strong>: Toca o mantén pulsado, o arrastra la barra de potencia',
      guide_ctrl_mobile_li2: '<strong>Desplazar Cámara</strong>: Arrastra el cielo/terreno o toca el minimapa',
      guide_ctrl_mobile_li3: '<strong>Ver Rivales</strong>: Toca una tarjeta de jugador arriba para centrar y ver distancia',
      guide_ctrl_pc_t: '⌨️ Atajos de Teclado (PC)',
      guide_ctrl_pc_li1: '<strong>Flechas ← / →</strong>: Mover tanque y cambiar dirección',
      guide_ctrl_pc_li2: '<strong>Flechas ↑ / ↓</strong>: Subir / bajar el ángulo del cañón',
      guide_ctrl_pc_li3: '<strong>Barra Espaciadora</strong>: Mantener para cargar potencia y soltar para disparar',
      guide_ctrl_pc_li4: '<strong>Tecla Enter</strong>: Disparar inmediatamente con la potencia actual',

      guide_wpn_title: 'Especificaciones de Proyectiles',
      guide_wpn_sub: 'Cada munición tiene su diseño, sonido, radio explosivo y cráter único',
      th_wpn: 'Proyectil',
      th_ammo: 'Munición',
      th_shots: 'Tiros',
      th_dmg: 'Daño Base',
      th_splash: 'Explosión',
      th_crater: 'Cráter',
      td_unlimited: '∞ (Ilimitada)',
      td_1shot: '1 tiro',
      td_2shots: '2 cohetes',
      td_2cnt: '2 usos',
      td_1cnt: '1 uso',
      td_instant: 'Instantáneo',
      td_nodmg: '0 (Sin daño)',
      td_heal: '+35 HP Cura',
      guide_wpn_note1: '<strong>💣 Normal y 🚀 Doble</strong>: Bala estándar ilimitada y cohetes dobles consecutivos con gran daño acumulado.',
      guide_wpn_note2: '<strong>☢️ Mega Bomba</strong>: 2 por partida. Gran radio explosivo (96px) y enorme cráter (74px).',
      guide_wpn_note3: '<strong>💥 División Aérea ×5 (5/partida)</strong>: Pulsa DIVIDIR en vuelo (Normal/Doble/Mega) para soltar 5 bombas (20% daño c/u) sobre el objetivo.',
      guide_wpn_note4: '<strong>🌀 Teletransporte y 🔧 Kit Cura</strong>: Teletransporta tu tanque al impacto o recupera +35 HP al instante.',

      guide_tank_title: 'Clases de Tanques',
      guide_tank_sub: '4 tanques únicos con distinta vida, combustible, multiplicador de daño y cráter',
      gt_cannon_name: 'CAÑÓN (CANNON)',
      gt_cannon_sub: 'Tanque Equilibrado',
      gt_duke_name: 'DUQUE PESADO (DUKE)',
      gt_duke_sub: 'Artillería Pesada',
      gt_multi_name: 'CRÁTER (CRATER)',
      gt_multi_sub: 'Destructor de Terreno',
      gt_laser_name: 'VELOCIDAD (SPEED)',
      gt_laser_sub: 'Tanque Flotante Ágil',
      stat_maxhp: 'HP Máx',
      stat_fuel: 'Combust.',
      stat_dmgmult: 'Daño',
      stat_cratermult: 'Cráter',
      stat_angle: 'Ángulo',

      guide_matrix_title: 'Tabla de Daño por Impacto Directo',
      guide_matrix_sub: 'Daño real de HP en impacto directo tras aplicar el multiplicador de cada tanque',
      th_shooter: 'Tanque (Multiplicador)',
      th_normal_hit: '💣 Normal',
      th_double_hit: '🚀 Doble (1 / Total)',
      th_power_hit: '☢️ Mega Bomba',
      gf_direct_b: '🎯 Impacto Directo (100% Daño)',
      gf_direct_p: 'Impactar a menos de <strong>14.3 px</strong> del centro aplica el 100% del daño de la tabla.',
      gf_splash_b: '💥 Atenuación por Onda Expansiva',
      gf_splash_p: 'Dentro de <strong>splashRadius</strong> el daño disminuye linealmente hasta <strong>~22% (mín. -4 HP)</strong> en el borde.',
      gf_sink_b: '🌊 Caída al Agua (KO Instantáneo)',
      gf_sink_p: 'Si un cráter hunde el suelo y el tanque cae bajo el nivel del agua, queda <strong>eliminado al instante (-999 HP)</strong>.',
      btn_guide_bottom_back: '◀ Volver al Menú Principal',

      // Dynamic JS Messages
      default_nick: 'Artillero',
      default_room_title: 'Sala de {nick}',
      ai_name_1: 'AlfaIA',
      ai_name_2: 'Halcón',
      ai_name_3: 'TitánIA',
      local_player_fmt: 'Jugador {n}',
      tier_names: {
        훈련병: 'Recluta',
        일반병: 'Soldado',
        숙련병: 'Veterano',
        정예병: 'Élite',
        에이스: 'As',
        마스터: 'Maestro',
        전설보스: 'Leyenda'
      },
      toast_boot_abnormal: '⚠️ +1 Derrota registrada porque la partida anterior se cerró abruptamente.',
      toast_mid_exit: '⚠️ +1 Derrota registrada por abandonar la partida.',
      toast_practice_start: '🎯 Práctica de Tiro ({theme}) — ¡Calcula el viento y acierta a los blancos!',
      toast_ai_start: '💣 [NV.{lv}/{maxLv} · {tier}{supply}] ¡Batalla {n}J! [Mapa: {theme}]',
      toast_local_start: '💣 ¡Tank Clash {n}J Iniciado! [Mapa: {theme}]',
      toast_supply_tag: ' · 🎁Suministro',
      toast_multi_start: '🌐 ¡Partida Online {n}J Iniciada!',
      toast_local_turn: '¡Turno de {badge} {nick}!',
      toast_empty_ammo: '⚠️ ¡Sin munición especial restante!',
      toast_timeout_fire: '⏰ ¡Tiempo límite (30s)! Disparo automático al azar.',
      toast_timeout_other: '⏰ Tiempo agotado (30s) — disparo automático al azar.',
      toast_no_error: 'Ha ocurrido un error.',
      toast_player_left: '🚪 {nick} salió (+1 Derrota). ¡La partida continúa con los jugadores restantes!',
      toast_forfeit_win: '🏆 ¡{nick} abandonó! +1 Victoria otorgada — volviendo a la sala.',
      toast_rematch_timeout: '⏰ Tiempo de revancha agotado (30s) — regresando a la sala.',
      toast_rematch_exit: '🚪 {nick} salió — regresando a la sala.',
      toast_inspect_dist: '🔭 {nick} (HP {hp}/{maxHp}) — Distancia ~{dx}m',
      alert_already_supplied: '¡El suministro completo (Mega+1, Doble+1, Cura+1, HP+15) ya está equipado!',

      hud_practice_turn: 'Práctica · {score} pts',
      hud_my_turn: '¡Tu Turno!',
      hud_other_turn: 'Turno: {nick}',
      hud_wind_calm: 'Calma 0',
      hud_wind_title: 'Viento (Cambia cada 3 rondas · quedan {n} rondas)',
      hud_role_me: 'TÚ',
      hud_role_enemy: 'RIVAL',
      hud_role_practice: 'TÚ',
      hud_turn_tag: 'TURNO',
      hud_dead: 'KO 💀',
      hud_score_unit: '{n} pts',

      flt_heal: '+{n} HP ¡Curado!',
      flt_splash: '💦 ¡Al agua!',
      flt_sink: '🌊 ¡Hundido!',
      flt_kill: '💥 -{n} ¡KO!',
      flt_target_hit: '🎯 ¡Blanco! +100 pts',
      flt_scatter_split: '💥 ¡División ×5! (20%×5)',
      flt_scatter_hit: '🎯 ¡Impacto ×5! +{n} pts',

      lobby_status_playing_sm: 'Jugando {n}J',
      lobby_status_playing_lg: 'En juego ({n}J)',
      lobby_status_open_sm: '{n}/{max} Libre',
      lobby_status_open_lg: 'Abierta {n}/{max} ({n}J listo)',
      lobby_status_wait_sm: '{n}/{max} Espera',
      lobby_status_wait_lg: 'Esperando {n}/{max}',
      lobby_btn_playing: 'En juego',
      lobby_btn_full: 'Llena',
      lobby_btn_join: 'Unirse ▶',

      room_mode_ready_sm: '{n}J ({n}/4)',
      room_mode_ready_lg: '{n} Jugadores → Modo {n}J',
      room_mode_wait_sm: 'Espera ({n}/4)',
      room_mode_wait_lg: 'Esperando ({n}/4)',
      room_host_badge: '👑 Anfitrión',
      room_me_tag: '(Tú)',
      room_wl_fmt: '{w}G {l}P',
      room_empty_slot: '{n}J Ranura Libre',
      room_empty_wait: 'Esperando jugador...',
      room_start_need: '⏳ Mínimo 2 jugadores para iniciar (1/4)',
      room_start_ok: '🚀 ¡Iniciar Batalla {n}J! ({n}/4)',
      room_guest_wait: '⏳ ¡Esperando al anfitrión para partida {n}J! ({n}/4)',
      room_notice_enter: '👋 ¡{nick} se unió! ({n}J ahora)',
      room_notice_leave: '🚪 {nick} salió. (Quedan {n})',
      err_room_playing: 'La partida ya está en curso.',
      err_room_full: 'La sala está llena (máx. 4 jugadores).',
      fallback_opponent: 'Rival',
      fallback_host: 'Anfitrión',
      fallback_user: 'Jugador',

      modal_rematch_vote: '⚔️ Votos Revancha: {v} / {t}',
      modal_rematch_timer: '⏱️ {n}s',
      modal_rank_4th: '4.º',
      modal_rank_meta: 'KO {k} · Daño {d}',
      modal_multi_win: '🏆 ¡Victoria #1!',
      modal_multi_lose: '💔 Derrota ({sub})',
      modal_multi_lose_winner: 'Ganó {nick}',
      modal_multi_lose_none: 'Derrota ajustada',
      modal_multi_draw: '🤝 ¡Empate!',
      modal_multi_sub: 'Elige Revancha en 30s para iniciar de nuevo al instante.',
      modal_local_win: '🏆 ¡Victoria de {nick}!',
      modal_local_draw: '🤝 ¡Empate!',
      modal_local_sub: 'Partida local {n}J finalizada',
      modal_ai_draw_title: '🤝 ¡Empate Nivel {lv}!',
      modal_ai_draw_sub: '¡Destrucción simultánea! Reintenta el Nivel {lv} o sal al menú.',
      modal_ai_retry_btn: '🔄 Reintentar Nivel {lv}',
      modal_ai_win_title: '🏆 ¡Nivel {lv} Superado!',
      modal_ai_win_sub: '¡Venciste a {c} IA! Avanza al Nivel {nextLv} ({tier}).',
      modal_ai_next_btn: '▶️ Siguiente: Nivel {nextLv}',
      modal_ai_master_title: '👑 ¡Maestro Nivel {maxLv}!',
      modal_ai_master_sub: '¡Felicidades! ¡Conquistaste todos los niveles IA de 1 a {maxLv}!',
      modal_ai_master_btn: '🔄 Reiniciar desde Nv.1',
      modal_ai_lose_title: '💔 Nivel {lv} Fallido...',
      modal_ai_lose_sub: 'Derrotado por {nick}. Reintenta el Nivel {lv} o sal.',

      ad_badge_rewarded: 'AdMob Recompensa Test',
      ad_badge_interstitial: 'AdMob Intersticial Test',
      ad_title_rewarded: '📺 Anuncio de Prueba con Recompensa',
      ad_title_interstitial: '📺 Anuncio Intersticial de Prueba',
      ad_kind_rewarded: 'Video Recompensado (Mega+1 · Doble+1 · Cura+1 · HP+15)',
      ad_kind_interstitial: 'Anuncio Intersticial (Cada 2 partidas)',
      ad_watching: '⏳ Viendo anuncio... ({s}s)',
      ad_left: 'Quedan {s}s',
      ad_done: 'Completado',
      ad_close_rewarded: '🎁 Reclamar Recompensa ✕',
      ad_close_interstitial: '▶️ Cerrar Anuncio ✕',

      ai_note_heal: '🔧 [Nv.{lv} {tier}] ¡Kit de Reparación!',
      ai_note_radar: '📡 [Nv.{lv} {tier}] Radar de Precisión ({dist}m)',
      ai_note_probe: '📡 [Nv.{lv} {tier}] Tiro de Sondeo ({dist}m)',
      ai_note_zero1: '🎯 [Nv.{lv} {tier}] Ajustando Puntería',
      ai_note_zero2: '🎯 [Nv.{lv} {tier}] Fijando Objetivo',
      ai_note_lock: '🔥 [Nv.{lv} {tier}] ¡Blanco Fijado! Fuego Preciso',
      ai_note_scatter: ' · 💥Dividir({cnt}/5)'
    }
  };

  let currentLang = detectDeviceLanguage();

  function formatStr(str, vars) {
    if (!vars || typeof str !== 'string') return str;
    return str.replace(/\{(\w+)\}/g, (_, k) => (k in vars ? String(vars[k]) : `{${k}}`));
  }

  function t(key, vars) {
    const dict = TRANSLATIONS[currentLang] || TRANSLATIONS.en;
    let val = dict[key];
    if (val === undefined) val = TRANSLATIONS.en[key];
    if (val === undefined) val = TRANSLATIONS.ko[key];
    if (typeof val === 'string') return formatStr(val, vars);
    return val !== undefined ? val : key;
  }

  function tierName(koreanTier) {
    const map = t('tier_names');
    if (map && typeof map === 'object' && map[koreanTier]) return map[koreanTier];
    return koreanTier || '';
  }

  function tankName(tankId, shortFlag = false) {
    if (tankId === 'duke' && shortFlag) return t('tank_duke_short');
    if (tankId === 'cannon' || tankId === 'duke' || tankId === 'multi' || tankId === 'laser') {
      return t(`tank_${tankId}_name`);
    }
    return tankId;
  }

  function tankSub(tankId) {
    if (tankId === 'cannon' || tankId === 'duke' || tankId === 'multi' || tankId === 'laser') {
      return t(`tank_sub_${tankId}`);
    }
    return '';
  }

  function mapName(mapId, shortFlag = false) {
    const prefix = shortFlag ? 'map_short_' : 'map_';
    if (
      mapId === 'random' ||
      mapId === 'mountains' ||
      mapId === 'canyon' ||
      mapId === 'hills' ||
      mapId === 'twinpeaks' ||
      mapId === 'terrace'
    ) {
      return t(prefix + mapId);
    }
    return t(prefix + 'hills');
  }

  function formatAiNote(rawNote) {
    if (!rawNote || typeof rawNote !== 'string') return '';
    if (currentLang === 'ko') return rawNote;

    if (rawNote.includes('30초 제한시간 초과')) {
      return t('toast_timeout_other');
    }

    const headerMatch = rawNote.match(/\[Lv\.(\d+)\s+([^\]]+)\]/);
    const lv = headerMatch ? headerMatch[1] : '1';
    const tier = tierName(headerMatch ? headerMatch[2].trim() : '훈련병');
    const distMatch = rawNote.match(/(\d+)m/);
    const dist = distMatch ? distMatch[1] : '0';

    let out = rawNote;
    if (rawNote.includes('긴급 수리 키트')) {
      out = t('ai_note_heal', { lv, tier });
    } else if (rawNote.includes('정밀 레이더 초탄')) {
      out = t('ai_note_radar', { lv, tier, dist });
    } else if (rawNote.includes('초기 탐색 사격')) {
      out = t('ai_note_probe', { lv, tier, dist });
    } else if (rawNote.includes('1차 영점 보정')) {
      out = t('ai_note_zero1', { lv, tier });
    } else if (rawNote.includes('정밀 영점 수렴')) {
      out = t('ai_note_zero2', { lv, tier });
    } else if (rawNote.includes('영점 고정 완료')) {
      out = t('ai_note_lock', { lv, tier });
    }

    const scatterMatch = rawNote.match(/산개\((\d+)\/5\)/);
    if (scatterMatch) {
      out += t('ai_note_scatter', { cnt: scatterMatch[1] });
    }
    return out;
  }

  function applyDomTranslations() {
    if (typeof document === 'undefined') return;
    document.documentElement.lang = currentLang;
    document.title = t('page_title');

    document.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.getAttribute('data-i18n');
      if (key) el.textContent = t(key);
    });
    document.querySelectorAll('[data-i18n-html]').forEach((el) => {
      const key = el.getAttribute('data-i18n-html');
      if (key) el.innerHTML = t(key);
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
      const key = el.getAttribute('data-i18n-placeholder');
      if (key) el.setAttribute('placeholder', t(key));
    });
    document.querySelectorAll('[data-i18n-title]').forEach((el) => {
      const key = el.getAttribute('data-i18n-title');
      if (key) el.setAttribute('title', t(key));
    });

    document.querySelectorAll('.lang-btn').forEach((btn) => {
      const l = btn.getAttribute('data-lang');
      btn.classList.toggle('active', l === currentLang);
      btn.setAttribute('aria-pressed', String(l === currentLang));
    });

    const stamps = [
      { idx: 0, msgKey: 'stamp_1_msg' },
      { idx: 1, msgKey: 'stamp_2_msg' },
      { idx: 2, msgKey: 'stamp_3_msg' },
      { idx: 3, msgKey: 'stamp_4_msg' }
    ];
    const stampBtns = document.querySelectorAll('.quick-chat-stamps .stamp-btn');
    stamps.forEach((s) => {
      if (stampBtns[s.idx]) {
        stampBtns[s.idx].setAttribute('data-msg', t(s.msgKey));
      }
    });

    const nickInput = document.getElementById('input-nickname');
    if (nickInput) {
      const curVal = nickInput.value.trim();
      if (
        (curVal === '명사수' || curVal === 'Ace' || curVal === 'Artillero') &&
        curVal !== t('default_nick')
      ) {
        // Keep user's explicit custom nickname untouched; only update if it's default auto-placeholder
      }
    }
  }

  function setLang(lang) {
    const next = SUPPORTED.includes(lang) ? lang : 'en';
    currentLang = next;
    try {
      if (root.TankClashAndroid && typeof root.TankClashAndroid.setAppLanguage === 'function') {
        root.TankClashAndroid.setAppLanguage(next);
      }
    } catch (e) {}
    applyDomTranslations();
    return currentLang;
  }

  function getLang() {
    return currentLang;
  }

  root.TankI18n = {
    SUPPORTED,
    detectDeviceLanguage,
    getLang,
    setLang,
    t,
    tierName,
    tankName,
    tankSub,
    mapName,
    formatAiNote,
    applyDomTranslations
  };
})(typeof window !== 'undefined' ? window : globalThis);
