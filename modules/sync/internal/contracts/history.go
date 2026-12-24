package contracts

// HistoryVideo contains only the stable identity and bounded display text of an
// online video. It deliberately excludes room state and provider responses.
type HistoryVideo struct {
	Kind         string `json:"kind"`
	BVID         string `json:"bvid,omitempty"`
	CID          string `json:"cid,omitempty"`
	Part         int64  `json:"part,omitempty"`
	EpisodeID    string `json:"episodeId,omitempty"`
	SeriesID     string `json:"seriesId,omitempty"`
	SourceKey    string `json:"sourceKey,omitempty"`
	Episode      int64  `json:"episode,omitempty"`
	Title        string `json:"title"`
	EpisodeTitle string `json:"episodeTitle"`
}

// DecodeHistoryVideo validates an exact personal-history record.
func DecodeHistoryVideo(data []byte) (HistoryVideo, error) {
	o, err := DecodeObject(data)
	if err != nil {
		return HistoryVideo{}, ErrInvalidInput
	}
	kind, _ := o["kind"].(string)
	title, t := o["title"].(string)
	episodeTitle, e := o["episodeTitle"].(string)
	if !t || !boundedText(title, 160, 640) || !e || !boundedText(episodeTitle, 160, 640) {
		return HistoryVideo{}, ErrInvalidInput
	}
	v := HistoryVideo{Kind: kind, Title: title, EpisodeTitle: episodeTitle}
	switch kind {
	case "bilibili":
		fields := []string{"kind", "bvid", "cid", "part", "title", "episodeTitle"}
		if episode, exists := o["episodeId"]; exists {
			id, ok := episode.(string)
			if !ok || !decimalIDPattern.MatchString(id) {
				return HistoryVideo{}, ErrInvalidInput
			}
			v.EpisodeID = id
			fields = append(fields, "episodeId")
		}
		bvid, _ := o["bvid"].(string)
		cid, _ := o["cid"].(string)
		part, ok := integer(o["part"], 1, 10000)
		if !shape(o, fields...) || !bvidPattern.MatchString(bvid) || !cidPattern.MatchString(cid) || !ok || (v.EpisodeID != "" && part != 1) {
			return HistoryVideo{}, ErrInvalidInput
		}
		v.BVID, v.CID, v.Part = bvid, cid, part
	case "age":
		seriesID, sourceKey, episode, valid := ageSelection(o)
		if !shape(o, "kind", "seriesId", "sourceKey", "episode", "title", "episodeTitle") || !valid {
			return HistoryVideo{}, ErrInvalidInput
		}
		v.SeriesID, v.SourceKey, v.Episode = seriesID, sourceKey, episode
	default:
		return HistoryVideo{}, ErrInvalidInput
	}
	return v, nil
}
