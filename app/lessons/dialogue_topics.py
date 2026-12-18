"""Original bilingual, read-through dialogue scenes for the talk list."""

from __future__ import annotations

from app.lesson_builder import _lesson, _line, phrase, vocab


DEFAULT_SOURCE_NOTE = "原创中英对照场景对话：讨论英语学习应用的产品界面协作。"
TRAVEL_NOTE = "原创中英对照场景对话：出国旅行中的机场、酒店、餐厅与问路。"


def _scene_topic(
    *,
    lesson_id: str,
    title: str,
    title_zh: str,
    scene_zh: str,
    dialogue: list[dict],
    source_note: str = DEFAULT_SOURCE_NOTE,
    group_zh: str = "产品界面协作",
) -> dict:
    lesson = _lesson(
        lesson_id=lesson_id,
        title=title,
        title_zh=title_zh,
        month=3,
        level="CET-4",
        source_note=source_note,
        task_title_zh=f"场景：{title_zh}",
        task_placeholder="",
        submit_label="",
        empty_error="",
        brief_zh=scene_zh,
        hear_label_zh="完整对话场景",
        expressions=[],
        dialogue=dialogue,
        questions=[],
        goals=[],
        passage=None,
        scene_only=True,
    )
    lesson["group_zh"] = group_zh
    return lesson


UI_FEEDBACK = _scene_topic(
    lesson_id="dialogue-ui-feedback-scene",
    title="Keep the Palette, Soften the Background",
    title_zh="保留配色，只把背景调柔和",
    scene_zh="Mira 和设计师 Leo 一起检查英语学习应用的阅读页面。大面积蓝紫色卡片有些抢眼，Leo 提议改成灰色。Mira 希望保留原有配色，只把背景调柔和，并确认文字和按钮仍然好用。",
    dialogue=[
        _line(
            "you", "Mira · 产品负责人", "Leo，我在上课前检查阅读页面。这张大卡片有点太亮了，让我总忍不住先看卡片，而不是文章。",
            "Leo, I'm reviewing the reading page before a lesson. The large card is a little too bright. It ",
            phrase("pulls my attention away", phonetic="/pʊlz maɪ əˈtenʃən əˈweɪ/", sense_zh="把我的注意力从……拉开"),
            " from the article.",
        ),
        _line(
            "designer", "Leo · 设计师", "你想让我把蓝紫色都换成灰色吗？",
            "Would you like me to replace the blue-purple colors with gray?",
        ),
        _line(
            "you", "Mira · 产品负责人", "不用。请保留原来的配色，只把大面积背景调浅一个色号。",
            "No. Please keep the original ",
            vocab("palette", phonetic="/ˈpælət/", pos="名词", sense_zh="配色方案"),
            ". Just make the large background ",
            phrase("one shade lighter", phonetic="/wʌn ʃeɪd ˈlaɪtə/", sense_zh="浅一个色号"),
            ".",
        ),
        _line(
            "designer", "Leo · 设计师", "卡片布局和按钮也要改吗？",
            "Should I change the card layout or the button too?",
        ),
        _line(
            "you", "Mira · 产品负责人", "请保持布局和按钮原样。我只想把背景调柔和一点。",
            "Please leave the layout and button as they are. I only want the background to feel ",
            vocab("softer", phonetic="/ˈsɒftə/", pos="形容词", sense_zh="更柔和的"),
            ".",
        ),
        _line(
            "designer", "Leo · 设计师", "我该怎么检查新版本？",
            "How should I check the new version?",
        ),
        _line(
            "you", "Mira · 产品负责人", "请在手机和桌面检查文字对比度。再点一下按钮，确认它仍然打开同一篇文章。",
            "Please check the text ",
            vocab("contrast", phonetic="/ˈkɒntrɑːst/", pos="名词", sense_zh="对比度"),
            " on both phone and desktop. Then tap the button and make sure it still opens the same article.",
        ),
        _line(
            "designer", "Leo · 设计师", "我只会调浅背景，并发来两种尺寸的截图。",
            "I'll lighten only the background and send screenshots from both screen sizes.",
        ),
        _line(
            "you", "Mira · 产品负责人", "很好。只要文字仍清晰、按钮也能正常使用，我们就保留这个版本。",
            "Great. If the text stays clear and the button works, we can keep this version.",
        ),
    ],
)


REVIEW_BUTTONS = _scene_topic(
    lesson_id="dialogue-review-buttons",
    title="Add a “Don't Know” Button",
    title_zh="在“会”旁边加上“不会”",
    scene_zh="Mira 正在阅读一篇英语文章，并用单词弹窗复习生词。弹窗现在有“会”按钮，她希望加上“不会”，放在“会”的左边，同时保留现有的复习安排和操作顺序。",
    dialogue=[
        _line(
            "you", "Mira · 产品负责人", "Leo，单词弹窗里现在只有“会”。有些词我还不认识，需要一个“不会”选项。",
            "Leo, the word popup has a “Know” button. Sometimes I need a “Don't know” choice too.",
        ),
        _line(
            "designer", "Leo · 设计师", "你想把它放在哪里？",
            "Where would you like it?",
        ),
        _line(
            "you", "Mira · 产品负责人", "把“不会”放左边，“会”放右边。",
            "Put “Don't know” on the left and “Know” on the right.",
        ),
        _line(
            "designer", "Leo · 设计师", "新按钮要使用一套新的复习安排吗？",
            "Should it use a new review schedule?",
        ),
        _line(
            "you", "Mira · 产品负责人", "不用。沿用现有的“不会”结果，不要改复习安排。",
            "No. Use the existing “Don't know” result. Please keep the ",
            vocab("review schedule", phonetic="/rɪˈvjuː ˌʃedjuːl/", pos="名词短语", sense_zh="复习安排"),
            " unchanged.",
        ),
        _line(
            "designer", "Leo · 设计师", "选完以后要做什么？",
            "What should happen after I choose an answer?",
        ),
        _line(
            "you", "Mira · 产品负责人", "保存一次答案，然后显示下一个词。保持现在的操作流程。",
            "Save my answer once, then show me the next word. Keep the current flow.",
        ),
        _line(
            "designer", "Leo · 设计师", "明白。我会加上左边的按钮，保留现有复习方式。",
            "Got it. I'll add the new button and keep the existing review behavior.",
        ),
        _line(
            "you", "Mira · 产品负责人", "很好。请确认手机和桌面上的两个按钮都能用。",
            "Great. Please check that both buttons work on phone and desktop.",
        ),
    ],
)


SELECTED_STATE = _scene_topic(
    lesson_id="dialogue-selected-state",
    title="Make the Selected Lesson Clear",
    title_zh="让选中的课程更清楚",
    scene_zh="Mira 在今天页的课程列表里不容易看出当前选中了哪一篇。Leo 想把选中状态做得更明显；两人讨论怎样保留蓝紫风格、提升辨识度，同时不让标识抢过标题。",
    dialogue=[
        _line(
            "you", "Mira · 产品负责人", "Leo，我不太容易看出列表里现在选中的是哪篇课程。",
            "Leo, it's hard to see which lesson is selected in the list.",
        ),
        _line(
            "designer", "Leo · 设计师", "我把整张卡片改成亮紫色，可以吗？",
            "Should I make the whole card bright purple?",
        ),
        _line(
            "you", "Mira · 产品负责人", "不用。保留蓝紫风格，但让选中标识清楚一些。",
            "No. Keep the blue-purple style, but make the selected marker easier to see.",
        ),
        _line(
            "designer", "Leo · 设计师", "可以用浅色背景和细边框吗？",
            "Could I use a light background and a thin ",
            vocab("outline", phonetic="/ˈaʊtlaɪn/", pos="名词", sense_zh="轮廓线；边框"),
            "?",
        ),
        _line(
            "you", "Mira · 产品负责人", "可以。保留课程编号和状态文字，标题也要看得清楚。",
            "Yes. Keep the lesson number and status. The title must stay clear.",
        ),
        _line(
            "designer", "Leo · 设计师", "手机上也要用同样的标识吗？",
            "Should I use the same marker on the phone?",
        ),
        _line(
            "you", "Mira · 产品负责人", "是的。手机和桌面都要容易认出来，但颜色不要太亮，也不要挡住文字。",
            "Yes. Make it clear on both phone and desktop, but not too bright. It should not cover the text.",
        ),
        _line(
            "designer", "Leo · 设计师", "我会柔和选中颜色，并检查两个尺寸的对比度。",
            "I'll soften the selected color and check the contrast on both screen sizes.",
        ),
        _line(
            "you", "Mira · 产品负责人", "很好。不要改变当前打开的课程或页面切换方式。",
            "Good. Please don't change the open lesson or how I move between pages.",
        ),
    ],
)


KEEP_STUDY_FLOW = _scene_topic(
    lesson_id="dialogue-keep-study-flow",
    title="Keep the Study Flow",
    title_zh="调整界面，保留学习流程",
    scene_zh="Mira 和 Leo 正在评审首页改版。Leo 想顺便移动导航、重做阅读步骤，还增加积分和每日等级；Mira 希望只调整视觉呈现，保留现有页面、课程进度和学习操作。",
    dialogue=[
        _line(
            "you", "Mira · 产品负责人", "Leo，新首页卡片看起来更安静了。不过我每天还要用原来的五个页面。",
            "Leo, the new home card looks calmer. But I still use the same five pages every day.",
        ),
        _line(
            "designer", "Leo · 设计师", "要不要我移动导航，再重新设计阅读流程？",
            "Would you like me to move the tabs and redesign the reading flow?",
        ),
        _line(
            "you", "Mira · 产品负责人", "请保留现在的导航和阅读步骤。我只想调整卡片颜色和间距。",
            "Please keep the current navigation and reading steps. I only asked for a change to the card color and spacing.",
        ),
        _line(
            "designer", "Leo · 设计师", "加上积分或每日等级，会不会更有趣？",
            "Would points or daily levels make the page more fun?",
        ),
        _line(
            "you", "Mira · 产品负责人", "不用。保留真实进度和复习信息，不要加积分或新等级。",
            "No. Keep the real progress and review information. Don't add points or new levels.",
        ),
        _line(
            "designer", "Leo · 设计师", "改完以后要检查什么？",
            "What should I check after the change?",
        ),
        _line(
            "you", "Mira · 产品负责人", "请打开原来的页面，确认按钮仍然正常。手机和桌面上都检查一遍。",
            "Open the same pages as before and check that the buttons still work. Please check both phone and desktop.",
        ),
        _line(
            "designer", "Leo · 设计师", "明白。我只改视觉样式，保留现有学习功能。",
            "Understood. I'll update the visual style and leave the learning features as they are.",
        ),
        _line(
            "you", "Mira · 产品负责人", "很好。先一起看截图，再决定要不要继续改。",
            "Great. Let's review the screenshots together before we make any more changes.",
        ),
    ],
)


AIRPORT_DELAY = _scene_topic(
    lesson_id="dialogue-airport-delay",
    title="Check In, Then Rebook",
    title_zh="机场值机，延误后改签",
    scene_zh="小林在机场柜台办理登机、托运行李，并询问登机口。广播通知航班延误后，她回到柜台改签下一班，并问能不能拿餐券或补偿。",
    source_note=TRAVEL_NOTE,
    group_zh="旅行对话",
    dialogue=[
        _line(
            "you", "小林 · 旅客", "你好，我要办理飞往伦敦的航班值机。",
            "Hi, I'd like to ",
            phrase("check in", phonetic="/tʃek ɪn/", sense_zh="办理值机；登记入住"),
            " for the flight to London.",
        ),
        _line(
            "agent", "Emma · 机场地勤", "好的。请出示护照和预订号。",
            "Sure. May I see your ",
            vocab("passport", phonetic="/ˈpɑːspɔːt/", pos="名词", sense_zh="护照"),
            " and ",
            phrase("booking number", phonetic="/ˈbʊkɪŋ ˌnʌmbə/", sense_zh="预订号"),
            ", please?",
        ),
        _line(
            "you", "小林 · 旅客", "在这里。我想托运这个包。",
            "Here you are. I'd like to ",
            phrase("check this bag", phonetic="/tʃek ðɪs bæɡ/", sense_zh="托运这个包"),
            ".",
        ),
        _line(
            "agent", "Emma · 机场地勤", "这是您的登机牌。登机口是 32 号，10:20 开始登机。",
            "Here's your ",
            vocab("boarding pass", phonetic="/ˈbɔːdɪŋ pɑːs/", pos="名词", sense_zh="登机牌"),
            ". Your ",
            vocab("gate", phonetic="/ɡeɪt/", pos="名词", sense_zh="登机口"),
            " is 32, and boarding starts at 10:20.",
        ),
        _line(
            "you", "小林 · 旅客", "谢谢。登机口离这里远吗？",
            "Thanks. Is the gate far from here?",
        ),
        _line(
            "agent", "Emma · 机场地勤", "走路大概十分钟。",
            "It's about a ten-minute walk.",
        ),
        _line(
            "you", "小林 · 旅客", "不好意思，广播说航班延误了。我能改签下一班吗？",
            "Excuse me, the announcement says the flight is ",
            vocab("delayed", phonetic="/dɪˈleɪd/", pos="形容词", sense_zh="延误的"),
            ". Can I change to the next flight?",
        ),
        _line(
            "agent", "Emma · 机场地勤", "可以。下一班今晚 8 点起飞，还有座位。",
            "Sure. The next flight leaves at 8 tonight, and there are seats ",
            vocab("available", phonetic="/əˈveɪləbl/", pos="形容词", sense_zh="有空的；可用的"),
            ".",
        ),
        _line(
            "you", "小林 · 旅客", "太好了。请帮我改签到那班。另外，我能拿餐券或补偿吗？",
            "Great. Please ",
            vocab("rebook", phonetic="/ˌriːˈbʊk/", pos="动词", sense_zh="改签；重新预订"),
            " me on that flight. Also, can I get a ",
            vocab("meal voucher", phonetic="/miːl ˈvaʊtʃə/", pos="名词短语", sense_zh="餐券"),
            " or some ",
            vocab("compensation", phonetic="/ˌkɒmpenˈseɪʃn/", pos="名词", sense_zh="补偿"),
            "?",
        ),
        _line(
            "agent", "Emma · 机场地勤", "我把餐券和新的登机牌放在一起。请留意屏幕上的新登机口。",
            "I'll put a meal voucher with your new boarding pass. Please ",
            phrase("keep an eye on", phonetic="/kiːp ən aɪ ɒn/", sense_zh="留意；盯着"),
            " the screen for the new gate.",
        ),
    ],
)


HOTEL_ROOM_ISSUE = _scene_topic(
    lesson_id="dialogue-hotel-room-issue",
    title="The Room Isn't What I Booked",
    title_zh="酒店房间和预订不一样",
    scene_zh="小林到酒店办理入住，发现预订的双床房变成了一张大床，房间没有热水而且很吵。她请前台换房，并问清早餐和退房时间。",
    source_note=TRAVEL_NOTE,
    group_zh="旅行对话",
    dialogue=[
        _line(
            "you", "小林 · 旅客", "你好，我用林这个名字订了房。我要办理入住。",
            "Hi, I have a booking ",
            phrase("under the name of", phonetic="/ˈʌndə ðə neɪm əv/", sense_zh="以……的名字（预订）"),
            " Lin. I'd like to check in.",
        ),
        _line(
            "frontdesk", "Amy · 酒店前台", "欢迎。请给我看一下护照。这是您的房卡，房间在 508。",
            "Welcome. May I see your passport, please? Here's your ",
            vocab("key card", phonetic="/ˈkiː kɑːd/", pos="名词短语", sense_zh="房卡"),
            " for room 508.",
        ),
        _line(
            "you", "小林 · 旅客", "谢谢。不过我订的是双床房，这间为什么只有一张大床？",
            "Thanks. But I booked a ",
            phrase("twin room", phonetic="/twɪn ruːm/", sense_zh="双床房"),
            ". Why does this room have only one big bed?",
        ),
        _line(
            "frontdesk", "Amy · 酒店前台", "抱歉，双床房今天都满了。",
            "Sorry, all our twin rooms are full today.",
        ),
        _line(
            "you", "小林 · 旅客", "而且房间里没有热水，外面也很吵。能帮我换个房间吗？",
            "Also, there's no hot water in the room, and it's very ",
            vocab("noisy", phonetic="/ˈnɔɪzi/", pos="形容词", sense_zh="吵闹的"),
            " outside. Could you change my room, please?",
        ),
        _line(
            "frontdesk", "Amy · 酒店前台", "我看看……十二楼有一间安静的双床房。",
            "Let me check... We have a quiet twin room on the 12th floor.",
        ),
        _line(
            "you", "小林 · 旅客", "那太好了。麻烦帮我换过去。早餐几点开始？",
            "That would be great. Please move me there. What time does breakfast start?",
        ),
        _line(
            "frontdesk", "Amy · 酒店前台", "早餐是早上 7 点到 10 点，在一楼餐厅。退房时间是中午 12 点。",
            "Breakfast is from 7 to 10 a.m. in the restaurant on the first floor. ",
            phrase("Check-out", phonetic="/ˈtʃekaʊt/", sense_zh="退房"),
            " is at noon.",
        ),
        _line(
            "you", "小林 · 旅客", "早餐包含在房费里吗？",
            "Is breakfast ",
            vocab("included", phonetic="/ɪnˈkluːdɪd/", pos="形容词", sense_zh="包含在内的"),
            " in the room price?",
        ),
        _line(
            "frontdesk", "Amy · 酒店前台", "包含的。我让人把新房卡送上去，也可以帮您拿行李。",
            "Yes, it's included. I'll send the new key card up, and someone can help with your bags.",
        ),
    ],
)


RESTAURANT_ORDER = _scene_topic(
    lesson_id="dialogue-restaurant-order-pay",
    title="A Table for Two, Please",
    title_zh="餐厅点餐、结账和打包",
    scene_zh="两位旅客在餐厅入座，问服务员推荐，点餐时说明不吃辣、想要清淡一点，中途请人加水，最后问账单、刷卡结账并打包剩下的菜。",
    source_note=TRAVEL_NOTE,
    group_zh="旅行对话",
    dialogue=[
        _line(
            "you", "小林 · 旅客", "晚上好，两位。有靠窗的桌子吗？",
            "Good evening. A ",
            phrase("table for two", phonetic="/ˈteɪbl fə tuː/", sense_zh="两人桌"),
            ", please. Do you have one by the window?",
        ),
        _line(
            "server", "Tom · 餐厅服务员", "有的，这边请。这是菜单。",
            "Yes, this way, please. Here's the menu.",
        ),
        _line(
            "you", "小林 · 旅客", "谢谢。有什么推荐吗？",
            "Thanks. What do you ",
            vocab("recommend", phonetic="/ˌrekəˈmend/", pos="动词", sense_zh="推荐"),
            "?",
        ),
        _line(
            "server", "Tom · 餐厅服务员", "今天的烤鸡和番茄意面都不错。",
            "The ",
            vocab("roast chicken", phonetic="/rəʊst ˈtʃɪkɪn/", pos="名词短语", sense_zh="烤鸡"),
            " and the tomato ",
            vocab("pasta", phonetic="/ˈpæstə/", pos="名词", sense_zh="意大利面"),
            " are both good today.",
        ),
        _line(
            "you", "小林 · 旅客", "我要烤鸡。我不吃辣，可以做清淡一点吗？",
            "I'll have the roast chicken. I don't eat ",
            vocab("spicy", phonetic="/ˈspaɪsi/", pos="形容词", sense_zh="辣的"),
            " food. Could you make it ",
            vocab("mild", phonetic="/maɪld/", pos="形容词", sense_zh="清淡的；不辣的"),
            "?",
        ),
        _line(
            "server", "Tom · 餐厅服务员", "没问题。要喝点什么吗？",
            "No problem. Anything to drink?",
        ),
        _line(
            "you", "小林 · 旅客", "只要水，谢谢。",
            "Just water, please.",
        ),
        _line(
            "server", "Tom · 餐厅服务员", "好的。这是您的烤鸡，请慢用。",
            "Sure. Here's your roast chicken. Enjoy!",
        ),
        _line(
            "you", "小林 · 旅客", "不好意思，可以再给我们加点水吗？也请给我们账单。可以刷卡，剩下的能打包吗？",
            "Excuse me, could we have ",
            phrase("some more water", phonetic="/sʌm mɔː ˈwɔːtə/", sense_zh="再添点水"),
            ", please? And could we have the bill? Can I ",
            phrase("pay by card", phonetic="/peɪ baɪ kɑːd/", sense_zh="刷卡支付"),
            ", and could you ",
            phrase("box up", phonetic="/bɒks ʌp/", sense_zh="打包"),
            " the rest?",
        ),
        _line(
            "server", "Tom · 餐厅服务员", "当然。这是账单。可以刷卡，我帮您把剩下的打包。",
            "Of course. Here's the bill. You can pay by card, and I'll box up the rest for you.",
        ),
    ],
)


DIRECTIONS_TRANSIT = _scene_topic(
    lesson_id="dialogue-directions-transit",
    title="Which Way to the Subway?",
    title_zh="问路、买票和打车",
    scene_zh="小林在街上向路人打听最近的地铁站和公交，确认方向和站数，问在哪里买票。后来她坐出租车去酒店，并先确认车费。",
    source_note=TRAVEL_NOTE,
    group_zh="旅行对话",
    dialogue=[
        _line(
            "you", "小林 · 旅客", "不好意思，请问最近的地铁站在哪里？",
            "Excuse me, where is the ",
            vocab("nearest", phonetic="/ˈnɪərɪst/", pos="形容词", sense_zh="最近的"),
            " ",
            phrase("subway station", phonetic="/ˈsʌbweɪ ˌsteɪʃn/", sense_zh="地铁站"),
            "?",
        ),
        _line(
            "local", "路人", "一直往前走，在第二个路口左转。",
            phrase("Go straight ahead", phonetic="/ɡəʊ streɪt əˈhed/", sense_zh="一直往前走"),
            " and turn left at the second corner.",
        ),
        _line(
            "you", "小林 · 旅客", "远吗？走路要多久？",
            "Is it far? How long does it take ",
            phrase("on foot", phonetic="/ɒn fʊt/", sense_zh="步行"),
            "?",
        ),
        _line(
            "local", "路人", "不远，大概五分钟。你也可以在街对面坐 12 路公交。",
            "Not far, about five minutes. You can also take bus 12 ",
            phrase("across the street", phonetic="/əˈkrɒs ðə striːt/", sense_zh="在街对面"),
            ".",
        ),
        _line(
            "you", "小林 · 旅客", "坐公交到市中心要几站？",
            "How many ",
            vocab("stops", phonetic="/stɒps/", pos="名词复数", sense_zh="站"),
            " is it to the city center by bus?",
        ),
        _line(
            "local", "路人", "四站。方向没错，就在那边上车，站牌上写着 City Center。",
            "Four stops. You're going ",
            phrase("the right way", phonetic="/ðə raɪt weɪ/", sense_zh="正确方向"),
            ". Get on over there; the ",
            vocab("sign", phonetic="/saɪn/", pos="名词", sense_zh="指示牌"),
            " says City Center.",
        ),
        _line(
            "you", "小林 · 旅客", "谢谢！请问在哪里买票？",
            "Thanks! Where can I buy a ticket?",
        ),
        _line(
            "local", "路人", "地铁站里有自动售票机，也可以用手机扫码。",
            "There are ",
            vocab("ticket machines", phonetic="/ˈtɪkɪt məˌʃiːnz/", pos="名词短语", sense_zh="自动售票机"),
            " in the subway station, and you can also ",
            phrase("scan the code", phonetic="/skæn ðə kəʊd/", sense_zh="扫码"),
            " with your phone.",
        ),
        _line(
            "you", "小林 · 旅客（在出租车上）", "师傅，能送我到这家酒店吗？车费大概多少？",
            "Driver, could you ",
            phrase("take me to", phonetic="/teɪk miː tə/", sense_zh="送我去"),
            " this hotel? About how much is the ",
            vocab("fare", phonetic="/feə/", pos="名词", sense_zh="车费"),
            "?",
        ),
        _line(
            "driver", "出租车司机", "大概二十美元，按计价器收费。我把您送到门口。",
            "It's about twenty dollars ",
            phrase("on the meter", phonetic="/ɒn ðə ˈmiːtə/", sense_zh="按计价器收费"),
            ". I can ",
            phrase("drop you at the door", phonetic="/drɒp juː ət ðə dɔː/", sense_zh="把您送到门口"),
            ".",
        ),
    ],
)


DIALOGUE_TOPICS = [
    UI_FEEDBACK,
    REVIEW_BUTTONS,
    SELECTED_STATE,
    KEEP_STUDY_FLOW,
    AIRPORT_DELAY,
    HOTEL_ROOM_ISSUE,
    RESTAURANT_ORDER,
    DIRECTIONS_TRANSIT,
]
