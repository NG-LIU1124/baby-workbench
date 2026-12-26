/**
 * 英文启蒙儿歌时间轴提词表（可选扩展）
 * 默认留空：播放或陪玩时自动展示亲子互动动作引导卡；
 * 家庭自用可按需在本地按曲目 id 补充 `{ t: 秒数, en: '文本' }` 时间轴数据。
 */
const SSS_TIMED_LYRICS = {};

function getTimedLyricsBySongId(songId) {
  return SSS_TIMED_LYRICS[songId] || [];
}

module.exports = {
  SSS_TIMED_LYRICS,
  getTimedLyricsBySongId
};
