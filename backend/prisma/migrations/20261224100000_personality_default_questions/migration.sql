-- Add the default draft and preserve any question or version already created by seed.
BEGIN;
INSERT INTO "PersonalityQuestion" ("id", "code", "dimension", "trait", "prompt", "updatedAt") VALUES
  (gen_random_uuid()::text, 'Q01', 'EI'::"PersonalityDimension", 'E', '{"vi":"Tôi cảm thấy tràn đầy năng lượng khi giao tiếp với nhiều người.","en":"I feel energized when interacting with many people.","zh-TW":"與許多人交流時，我覺得充滿活力。"}'::jsonb, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Q02', 'SN'::"PersonalityDimension", 'S', '{"vi":"Tôi thích những thông tin cụ thể hơn những ý tưởng trừu tượng.","en":"I prefer concrete information to abstract ideas.","zh-TW":"比起抽象的想法，我更喜歡具體的資訊。"}'::jsonb, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Q03', 'TF'::"PersonalityDimension", 'F', '{"vi":"Khi đưa ra quyết định, tôi thường cân nhắc ảnh hưởng đến cảm xúc của người khác.","en":"When making decisions, I often consider how they may affect other people’s feelings.","zh-TW":"做決定時，我通常會考量對他人感受的影響。"}'::jsonb, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Q04', 'JP'::"PersonalityDimension", 'J', '{"vi":"Tôi thích lên kế hoạch trước khi bắt đầu công việc.","en":"I like to make a plan before starting work.","zh-TW":"開始工作前，我喜歡先擬定計畫。"}'::jsonb, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Q05', 'EI'::"PersonalityDimension", 'I', '{"vi":"Tôi cần thời gian ở một mình để lấy lại năng lượng.","en":"I need time alone to recharge.","zh-TW":"我需要獨處的時間來恢復精力。"}'::jsonb, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Q06', 'SN'::"PersonalityDimension", 'N', '{"vi":"Tôi thường suy nghĩ về những khả năng có thể xảy ra trong tương lai.","en":"I often think about what might be possible in the future.","zh-TW":"我經常思考未來可能發生的事。"}'::jsonb, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Q07', 'TF'::"PersonalityDimension", 'T', '{"vi":"Tôi ưu tiên tính hợp lý và nhất quán khi đưa ra quyết định.","en":"I prioritize reasoning and consistency when making decisions.","zh-TW":"做決定時，我優先考量合理性與一致性。"}'::jsonb, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Q08', 'JP'::"PersonalityDimension", 'P', '{"vi":"Tôi thích giữ các lựa chọn mở thay vì quyết định quá sớm.","en":"I like to keep my options open instead of deciding too early.","zh-TW":"我喜歡保留選擇的彈性，避免太早做決定。"}'::jsonb, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Q09', 'EI'::"PersonalityDimension", 'E', '{"vi":"Tôi thường chủ động bắt chuyện trong môi trường mới.","en":"I often start conversations in unfamiliar settings.","zh-TW":"在陌生的環境裡，我通常會主動開啟話題。"}'::jsonb, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Q10', 'SN'::"PersonalityDimension", 'N', '{"vi":"Tôi thích khám phá ý nghĩa sâu xa đằng sau những sự việc.","en":"I like exploring the deeper meaning behind events.","zh-TW":"我喜歡探究事件背後更深層的意義。"}'::jsonb, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Q11', 'TF'::"PersonalityDimension", 'F', '{"vi":"Tôi thường cân nhắc hoàn cảnh riêng của mỗi người khi đưa ra quyết định.","en":"When making decisions, I often consider each person’s individual circumstances.","zh-TW":"做決定時，我通常會考量每個人的個別處境。"}'::jsonb, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Q12', 'JP'::"PersonalityDimension", 'J', '{"vi":"Tôi cảm thấy thoải mái khi công việc có lịch trình rõ ràng.","en":"I feel comfortable when work has a clear schedule.","zh-TW":"工作有明確的時程時，我覺得自在。"}'::jsonb, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Q13', 'EI'::"PersonalityDimension", 'I', '{"vi":"Tôi thường suy nghĩ kỹ trước khi chia sẻ ý kiến.","en":"I usually think carefully before sharing my opinion.","zh-TW":"分享意見前，我通常會先仔細思考。"}'::jsonb, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Q14', 'SN'::"PersonalityDimension", 'S', '{"vi":"Tôi thích học thông qua ví dụ và trải nghiệm thực tế.","en":"I like to learn through examples and hands-on experience.","zh-TW":"我喜歡透過例子與實際體驗來學習。"}'::jsonb, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Q15', 'TF'::"PersonalityDimension", 'T', '{"vi":"Khi có bất đồng, tôi thường tập trung vào việc phân tích lập luận.","en":"When there is a disagreement, I usually focus on analyzing the arguments.","zh-TW":"遇到意見分歧時，我通常會專注於分析各方的論點。"}'::jsonb, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Q16', 'JP'::"PersonalityDimension", 'P', '{"vi":"Tôi thích điều chỉnh kế hoạch trong quá trình thực hiện.","en":"I like to adjust plans as I carry them out.","zh-TW":"我喜歡在執行過程中調整計畫。"}'::jsonb, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Q17', 'EI'::"PersonalityDimension", 'E', '{"vi":"Tôi thích trao đổi ý tưởng trực tiếp với nhiều người.","en":"I like exchanging ideas directly with many people.","zh-TW":"我喜歡直接與許多人交換想法。"}'::jsonb, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Q18', 'SN'::"PersonalityDimension", 'N', '{"vi":"Khi tiếp nhận thông tin, tôi thường chú ý đến bức tranh tổng thể.","en":"When taking in information, I usually pay attention to the big picture.","zh-TW":"接收資訊時，我通常會注意整體脈絡。"}'::jsonb, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Q19', 'TF'::"PersonalityDimension", 'T', '{"vi":"Tôi thường đánh giá các phương án dựa trên tiêu chí khách quan.","en":"I often evaluate options using objective criteria.","zh-TW":"我通常根據客觀標準評估各種方案。"}'::jsonb, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Q20', 'JP'::"PersonalityDimension", 'P', '{"vi":"Tôi thích lịch trình có nhiều không gian linh hoạt.","en":"I prefer schedules with plenty of room for flexibility.","zh-TW":"我喜歡保留較多彈性的時程。"}'::jsonb, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Q21', 'EI'::"PersonalityDimension", 'I', '{"vi":"Tôi thích trò chuyện riêng với một vài người hơn tham gia nhóm đông.","en":"I prefer talking privately with a few people to joining a large group.","zh-TW":"比起參與大型團體，我更喜歡和少數人私下交談。"}'::jsonb, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Q22', 'SN'::"PersonalityDimension", 'S', '{"vi":"Tôi thường chú ý đến những chi tiết cụ thể trong công việc.","en":"I often pay attention to concrete details in my work.","zh-TW":"工作時，我通常會留意具體的細節。"}'::jsonb, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Q23', 'TF'::"PersonalityDimension", 'F', '{"vi":"Tôi coi trọng sự thấu hiểu và các giá trị cá nhân khi giải quyết bất đồng.","en":"I value understanding and personal values when resolving disagreements.","zh-TW":"化解分歧時，我重視相互理解與個人價值觀。"}'::jsonb, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Q24', 'JP'::"PersonalityDimension", 'J', '{"vi":"Tôi thích hoàn tất các quyết định để tập trung triển khai.","en":"I like to finalize decisions so I can focus on putting them into practice.","zh-TW":"我喜歡先確定決策，以便專心執行。"}'::jsonb, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Q25', 'EI'::"PersonalityDimension", 'E', '{"vi":"Việc thảo luận với người khác thường giúp tôi phát triển ý tưởng.","en":"Discussing things with others often helps me develop my ideas.","zh-TW":"與他人討論通常能幫助我發展自己的想法。"}'::jsonb, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Q26', 'SN'::"PersonalityDimension", 'N', '{"vi":"Tôi thường tưởng tượng ra những khả năng vượt ra ngoài tình huống hiện tại.","en":"I often imagine possibilities beyond the current situation.","zh-TW":"我常想像超出當前情境的各種可能性。"}'::jsonb, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Q27', 'TF'::"PersonalityDimension", 'T', '{"vi":"Tôi thường xem xét tính nhất quán của nguyên tắc khi đánh giá một vấn đề.","en":"When evaluating an issue, I often consider whether the principles are consistent.","zh-TW":"評估問題時，我通常會考量原則是否一致。"}'::jsonb, CURRENT_TIMESTAMP),
  (gen_random_uuid()::text, 'Q28', 'JP'::"PersonalityDimension", 'P', '{"vi":"Tôi thích khám phá các phương án mới ngay cả khi đã bắt đầu công việc.","en":"I like exploring new options even after I have started working.","zh-TW":"即使已經開始工作，我仍喜歡探索新的選項。"}'::jsonb, CURRENT_TIMESTAMP)
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "PersonalityAssessment" ("id", "key") VALUES (gen_random_uuid()::text, 'personality-default') ON CONFLICT ("key") DO NOTHING;

WITH draft AS (
  INSERT INTO "PersonalityVersion" ("id", "assessmentId", "number", "name", "description", "updatedAt")
  SELECT gen_random_uuid()::text, "id", 1, '{"vi":"Khảo sát tính cách","en":"Personality assessment","zh-TW":"性格評估"}'::jsonb,
    '{"vi":"Khảo sát nội bộ về xu hướng tính cách.","en":"An internal assessment of personality preferences.","zh-TW":"供內部使用的性格偏好評估。"}'::jsonb, CURRENT_TIMESTAMP
  FROM "PersonalityAssessment" WHERE "key" = 'personality-default'
  ON CONFLICT ("assessmentId", "number") DO NOTHING
  RETURNING "id"
)
INSERT INTO "PersonalityItem" ("id", "versionId", "questionId", "sortOrder")
SELECT gen_random_uuid()::text, draft."id", question."id", substring(question."code" from 2)::int - 1
FROM draft CROSS JOIN "PersonalityQuestion" AS question
WHERE question."code" IN ('Q01', 'Q02', 'Q03', 'Q04', 'Q05', 'Q06', 'Q07', 'Q08', 'Q09', 'Q10', 'Q11', 'Q12', 'Q13', 'Q14', 'Q15', 'Q16', 'Q17', 'Q18', 'Q19', 'Q20', 'Q21', 'Q22', 'Q23', 'Q24', 'Q25', 'Q26', 'Q27', 'Q28');
COMMIT;
