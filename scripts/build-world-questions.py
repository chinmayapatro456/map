#!/usr/bin/env python3
"""Build data/meta/questions.world.json — the World-mode question bank.

    python3 scripts/build-world-questions.py

Every question follows the schema in docs/HOW-TO-EXTEND.md §7
(`id, type, question, answer_code, level, explain, tags, source`) plus the
optional `exam`, `difficulty` and `region` fields that Phase 1 must ignore if it
does not use them. Answers are keyed on `iso3` for countries and on the stable
`id` slug carried by data/world/straits.json, seas.geojson and deserts.geojson —
never on a display name.

The facts are the standard world-geography ones taught from NCERT Class XI
(Fundamentals of Physical Geography) and NCERT Class XII (Fundamentals of Human
Geography), checked against the Natural Earth geometry this atlas draws, so that
"click the country" has one right answer on the map in front of the student.
"""
import json
import os

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(HERE, 'data', 'meta', 'questions.world.json')

NCERT_PHYS = 'NCERT Class XI, Fundamentals of Physical Geography'
NCERT_HUMAN = 'NCERT Class XII, Fundamentals of Human Geography'
NE = 'Natural Earth 1:50m geometry as drawn in this atlas'

Q = []


def add(question, answer, level, explain, tags, source, difficulty=1):
    Q.append({
        'id': 'wq%03d' % (len(Q) + 1),
        'type': 'map-click',
        'question': question,
        'answer_code': answer,
        'level': level,
        'explain': explain,
        'tags': tags,
        'source': source,
        'exam': ['upsc', 'state-psc'],
        'difficulty': difficulty,
    })


# --------------------------------------------------------------- the countries
COUNTRY = [
    ('Click the world\'s largest country by area.', 'RUS',
     'Russia covers 17.1 million km², about 11 per cent of the world\'s land.', ['area'], 1),
    ('Click the country with the world\'s largest population.', 'IND',
     'India passed China in 2023 and is now the most populous country.', ['population'], 2),
    ('Click the country whose capital is Canberra.', 'AUS',
     'Canberra was purpose-built as the capital, between Sydney and Melbourne.', ['capital'], 1),
    ('Click the country that administers Greenland, the world\'s largest island.', 'DNK',
     'Greenland is a self-governing territory of Denmark.', ['islands'], 2),
    ('Click the country that contains Lake Baikal, the world\'s deepest lake.', 'RUS',
     'Baikal reaches 1,642 m and holds about a fifth of the world\'s unfrozen fresh water.', ['lakes'], 2),
    ('Click the world\'s largest landlocked country.', 'KAZ',
     'Kazakhstan, 2.72 million km², is landlocked and larger than any other such state.', ['landlocked'], 2),
    ('Click the country that is the world\'s largest archipelago.', 'IDN',
     'Indonesia has over 17,000 islands, strung along the Sunda and Banda arcs.', ['islands'], 1),
    ('Click the country with the world\'s highest mountain.', 'NPL',
     'Mount Everest, 8,849 m, lies on the Nepal–China border.', ['relief'], 1),
    ('Click the country that contains K2, the world\'s second-highest peak.', 'PAK',
     'K2 stands in the Karakoram range in Gilgit-Baltistan.', ['relief'], 2),
    ('Click the country where the Tigris and Euphrates meet at the Shatt al-Arab.', 'IRQ',
     'The two rivers join near Basra and reach the Persian Gulf.', ['drainage'], 2),
    ('Click the country whose coast forms the northern shore of the Strait of Hormuz.', 'IRN',
     'Iran\'s coast closes the Persian Gulf; most Gulf oil leaves through this strait.', ['straits'], 2),
    ('Click the country that contains Mecca and the heart of the Rub\' al Khali.', 'SAU',
     'Saudi Arabia covers most of the Arabian peninsula and its great sand sea.', ['deserts'], 1),
    ('Click the country that the Bosphorus runs through.', 'TUR',
     'Turkey straddles the Bosphorus, between the Black Sea and the Mediterranean.', ['straits'], 2),
    ('Click the country where the Amu Darya ends at the Aral Sea.', 'UZB',
     'The Amu Darya\'s delta is in Uzbekistan; the sea itself has shrunk by nine-tenths.', ['drainage'], 3),
    ('Click the country with the larger share of the Thar Desert.', 'IND',
     'About 85 per cent of the Thar lies in Rajasthan; the rest is in Pakistan.', ['deserts'], 2),
    ('Click the country with the Namib Desert and the Skeleton Coast.', 'NAM',
     'The Namib is the world\'s oldest desert and runs along Namibia\'s Atlantic coast.', ['deserts'], 1),
    ('Click the country where the Okavango Delta spreads and evaporates.', 'BWA',
     'The Okavango drains into the Kalahari in Botswana and never reaches the sea.', ['drainage'], 2),
    ('Click the country where the Blue Nile leaves Lake Tana.', 'ETH',
     'Ethiopia\'s highlands supply most of the Nile\'s flood-season water.', ['drainage'], 2),
    ('Click the country with the largest share of Lake Victoria.', 'TZA',
     'Tanzania holds about half of Lake Victoria, the source of the White Nile.', ['lakes'], 3),
    ('Click the country with Africa\'s largest population.', 'NGA',
     'Nigeria\'s population passed 200 million and is Africa\'s largest.', ['population'], 1),
    ('Click the country where the Congo River reaches the Atlantic.', 'COD',
     'The Congo\'s mouth lies in the Democratic Republic of the Congo, at Muanda.', ['drainage'], 2),
    ('Click the country with the Cape of Good Hope.', 'ZAF',
     'The cape is the south-western tip of Africa, near Cape Town.', ['coasts'], 1),
    ('Click Africa\'s largest country by area.', 'DZA',
     'Algeria is about four-fifths desert and the largest African state.', ['area'], 1),
    ('Click the country separated from Spain by the Strait of Gibraltar.', 'MAR',
     'Morocco lies 14 km from Spain across the strait.', ['straits'], 1),
    ('Click the country where Mount Kenya, Africa\'s second-highest peak, stands.', 'KEN',
     'Mount Kenya is an extinct volcano on the equator, 5,199 m high.', ['relief'], 2),
    ('Click the landlocked country entirely surrounded by South Africa.', 'LSO',
     'Lesotho is a highland kingdom enclosed by South Africa.', ['landlocked'], 1),
    ('Click Africa\'s smallest mainland country.', 'GMB',
     'The Gambia is a thin strip along the Gambia river, enclosed by Senegal.', ['area'], 3),
    ('Click the country where the Suez Canal links two seas.', 'EGY',
     'The canal runs across the Isthmus of Suez from the Mediterranean to the Red Sea.', ['straits'], 1),
    ('Click the country with the Horn of Africa\'s easternmost cape (Guardafui).', 'SOM',
     'Cape Guardafui marks the tip of the Horn, facing the Gulf of Aden.', ['coasts'], 2),
    ('Click the country where the Ténéré desert lies.', 'NER',
     'The Ténéré is the sand sea of the southern Sahara, in Niger.', ['deserts'], 3),
    ('Click the country with the world\'s largest tropical rainforest.', 'BRA',
     'Brazil holds about 60 per cent of the Amazon basin.', ['vegetation'], 1),
    ('Click the country where the Panama Canal cuts the isthmus.', 'PAN',
     'The canal uses Gatun Lake and the Culebra Cut to join two oceans.', ['straits'], 1),
    ('Click the country that shares Hispaniola with Haiti.', 'DOM',
     'The Dominican Republic occupies the eastern two-thirds of the island.', ['islands'], 2),
    ('Click the largest island country of the Caribbean.', 'CUB',
     'Cuba is the largest island in the Greater Antilles.', ['islands'], 1),
    ('Click the country with the Great Barrier Reef.', 'AUS',
     'The reef runs 2,300 km along the Queensland coast.', ['coasts'], 1),
    ('Click the country with the Southern Alps and Cook Strait.', 'NZL',
     'New Zealand\'s South Island carries the Southern Alps and the Franz Josef glacier.', ['relief'], 1),
    ('Click the country with the Yucatán peninsula.', 'MEX',
     'The peninsula separates the Gulf of Mexico from the Caribbean Sea.', ['coasts'], 2),
    ('Click the country that administers the Galápagos Islands.', 'ECU',
     'The islands lie 1,000 km west of Ecuador in the Pacific.', ['islands'], 2),
    ('Click the country whose North Cape is Europe\'s northern tip.', 'NOR',
     'North Cape sits at 71° N on the Barents Sea.', ['coasts'], 2),
    ('Click the country on the eastern shore of the Gulf of Bothnia.', 'FIN',
     'Finland faces Sweden across the Gulf of Bothnia.', ['coasts'], 2),
    ('Click the country with the Sundarbans, the world\'s largest delta.', 'BGD',
     'The Ganga–Brahmaputra delta is shared with India but mostly lies in Bangladesh.', ['drainage'], 2),
    ('Click the landlocked Himalayan kingdom between India and China.', 'BTN',
     'Bhutan is landlocked, with the Great Himalaya along its north.', ['landlocked'], 1),
    ('Click the country that holds the Tibetan Plateau.', 'CHN',
     'The plateau, above 4,500 m, is the source of Asia\'s great rivers.', ['relief'], 2),
    ('Click the country where the Mekong delta reaches the sea.', 'VNM',
     'The Mekong splits into nine mouths in southern Vietnam.', ['drainage'], 2),
    ('Click the country with Angkor and the Tonle Sap.', 'KHM',
     'Tonle Sap is the lake that reverses its flow each monsoon.', ['lakes'], 2),
    ('Click the only landlocked country in Southeast Asia.', 'LAO',
     'Laos is enclosed by China, Vietnam, Cambodia, Thailand and Myanmar.', ['landlocked'], 2),
    ('Click the country with Mount Elbrus, Europe\'s highest peak.', 'RUS',
     'Elbrus, 5,642 m, stands in the Caucasus in southern Russia.', ['relief'], 2),
    ('Click the country with the Dead Sea\'s eastern shore.', 'JOR',
     'The Dead Sea, the lowest point on land, is shared by Jordan and Israel.', ['lakes'], 3),
    ('Click the country where the Blue and White Nile meet at Khartoum.', 'SDN',
     'Sudan\'s capital sits at the confluence of the two Niles.', ['drainage'], 2),
    ('Click the country that is South America\'s largest by area.', 'BRA',
     'Brazil covers about half the continent and five climate zones.', ['area'], 1),
    ('Click the country whose Atacama is the world\'s driest desert.', 'CHL',
     'Parts of the Atacama record almost no rainfall in a year.', ['deserts'], 2),
    ('Click the country with the highest de facto capital, La Paz.', 'BOL',
     'La Paz sits at about 3,600 m; Sucre is the constitutional capital.', ['capital'], 3),
    ('Click the country where Angel Falls drops off the Guiana Highlands.', 'VEN',
     'Angel Falls, 979 m, is the world\'s highest uninterrupted waterfall.', ['relief'], 2),
    ('Click the country that administers Easter Island.', 'CHL',
     'Rapa Nui lies 3,500 km west of Chile in the Pacific.', ['islands'], 3),
    ('Click the country with the Malay peninsula\'s south and northern Borneo.', 'MYS',
     'Malaysia is split between the peninsula and Sabah–Sarawak.', ['coasts'], 2),
    ('Click the country on the eastern shore of the Strait of Malacca.', 'MYS',
     'Sumatra faces Malaysia across the busiest chokepoint in Asia.', ['straits'], 2),
    ('Click the country where Mount Damavand, Asia\'s highest volcano, stands.', 'IRN',
     'Damavand, 5,610 m, rises in the Alborz range near Tehran.', ['relief'], 3),
    ('Click the country with the Gulf of Carpentaria on its north coast.', 'AUS',
     'The gulf lies between Arnhem Land and Cape York.', ['coasts'], 3),
    ('Click the country whose coast forms the Gulf of Guinea\'s north shore.', 'GHA',
     'Ghana\'s coast runs along the Gulf of Guinea in West Africa.', ['coasts'], 3),
]

for q, a, e, t, d in COUNTRY:
    add(q, a, 'world-country', e, ['world-geography'] + t, NCERT_PHYS, d)

# ---------------------------------------------------------------- the capitals
CAPITALS = [
    ('Click the country whose capital is Tokyo.', 'JPN', 'Tokyo is on Honshu, Japan\'s largest island.'),
    ('Click the country whose capital is Brasília.', 'BRA', 'Brasília was built inland in 1960 to pull development away from the coast.'),
    ('Click the country whose capital is Ottawa.', 'CAN', 'Ottawa lies on the Ottawa river in Ontario.'),
    ('Click the country whose capital is Wellington.', 'NZL', 'Wellington sits at the south end of the North Island.'),
    ('Click the country whose capital is Abuja.', 'NGA', 'Abuja replaced Lagos as capital in 1991.'),
    ('Click the country whose capital is Nairobi.', 'KEN', 'Nairobi began as a railway depot on the Uganda line.'),
    ('Click the country whose capital is Addis Ababa.', 'ETH', 'Addis Ababa hosts the African Union headquarters.'),
    ('Click the country whose capital is Cairo.', 'EGY', 'Cairo stands where the Nile leaves the desert for its delta.'),
    ('Click the country whose capital is Rabat.', 'MAR', 'Rabat is on the Atlantic, opposite Sale.'),
    ('Click the country whose capital is Ankara.', 'TUR', 'Ankara replaced Istanbul as capital in 1923.'),
    ('Click the country whose capital is Tehran.', 'IRN', 'Tehran lies south of the Alborz mountains.'),
    ('Click the country whose capital is Riyadh.', 'SAU', 'Riyadh is an oasis town at the centre of the peninsula.'),
    ('Click the country whose capital is Jakarta.', 'IDN', 'Jakarta is on Java\'s north-west coast.'),
    ('Click the country whose capital is Bangkok.', 'THA', 'Bangkok sits on the Chao Phraya delta.'),
    ('Click the country whose capital is Hanoi.', 'VNM', 'Hanoi is in the Red River delta in the north.'),
    ('Click the country whose capital is Manila.', 'PHL', 'Manila lies on Luzon, the largest island of the Philippines.'),
    ('Click the country whose capital is Kathmandu.', 'NPL', 'Kathmandu occupies a basin in the Lesser Himalaya.'),
    ('Click the country whose official capital is Sri Jayawardenepura Kotte.', 'LKA', 'The capital was moved from Colombo in 1985; Colombo remains the commercial centre.'),
    ('Click the country whose capital is Dhaka.', 'BGD', 'Dhaka lies on the Buriganga, a distributary of the Ganga delta.'),
    ('Click the country whose capital is Thimphu.', 'BTN', 'Thimphu is the only capital in the world without traffic lights, by choice.'),
    ('Click the country whose capital is Naypyidaw.', 'MMR', 'The capital moved from Yangon to Naypyidaw in 2005.'),
    ('Click the country whose capital is Ulaanbaatar.', 'MNG', 'Ulaanbaatar is on the Tuul river in the Mongolian steppe.'),
    ('Click the country whose capital is Tashkent.', 'UZB', 'Tashkent is the largest city in Central Asia.'),
    ('Click the country whose capital is Santiago.', 'CHL', 'Santiago sits in a basin between the Andes and the coastal range.'),
    ('Click the country whose capital is Lima.', 'PER', 'Lima is a desert city fed by Andean rivers.'),
    ('Click the country whose capital is Bogotá.', 'COL', 'Bogotá lies on a high plateau of the northern Andes.'),
    ('Click the country whose capital is Quito.', 'ECU', 'Quito sits almost on the equator at 2,850 m.'),
    ('Click the country whose capital is Caracas.', 'VEN', 'Caracas lies in a valley below the Avila, close to the Caribbean.'),
    ('Click the country whose capital is Buenos Aires.', 'ARG', 'Buenos Aires stands on the Rio de la Plata estuary.'),
    ('Click the country whose capital is Montevideo.', 'URY', 'Montevideo is on the Rio de la Plata, opposite Buenos Aires.'),
    ('Click the country whose capital is Asunción.', 'PRY', 'Asunción lies on the Paraguay river, near the Pilcomayo confluence.'),
    ('Click the country whose capital is Havana.', 'CUB', 'Havana is a port on Cuba\'s north-west coast.'),
    ('Click the country whose capital is Mexico City.', 'MEX', 'Mexico City is built on the drained bed of Lake Texcoco.'),
    ('Click the country whose executive capital is Pretoria.', 'ZAF', 'South Africa splits its capital functions: Pretoria, Cape Town and Bloemfontein.'),
    ('Click the country whose capital is Harare.', 'ZWE', 'Harare is on the highveld at about 1,480 m.'),
    ('Click the country whose capital is Lusaka.', 'ZMB', 'Lusaka sits on the plateau at about 1,280 m.'),
    ('Click the country whose capital is Maputo.', 'MOZ', 'Maputo is a port on the Indian Ocean in the south.'),
    ('Click the country whose capital is Luanda.', 'AGO', 'Luanda is Angola\'s Atlantic port and largest city.'),
    ('Click the country whose capital is Kinshasa.', 'COD', 'Kinshasa faces Brazzaville across the Congo river.'),
    ('Click the country whose capital is Dakar.', 'SEN', 'Dakar is on the Cape Verde peninsula, Africa\'s westernmost point.'),
    ('Click the country whose capital is Accra.', 'GHA', 'Accra lies on the Gulf of Guinea coast.'),
    ('Click the country whose official capital is Yamoussoukro.', 'CIV', 'The capital moved from Abidjan in 1983; Abidjan remains the economic centre.'),
    ('Click the country whose capital is Niamey.', 'NER', 'Niamey stands on the Niger river in the Sahel.'),
    ('Click the country whose capital is Khartoum.', 'SDN', 'Khartoum is at the confluence of the Blue and White Nile.'),
    ('Click the country whose capital is Mogadishu.', 'SOM', 'Mogadishu is a long-standing port on the Indian Ocean.'),
    ('Click the country whose capital is Kigali.', 'RWA', 'Kigali is built across several hills in central Rwanda.'),
    ('Click the country whose capital is Kampala.', 'UGA', 'Kampala sits just north of Lake Victoria.'),
    ('Click the country whose official capital is Dodoma.', 'TZA', 'The capital moved inland from Dar es Salaam in 1974.'),
    ('Click the country whose capital is Gaborone.', 'BWA', 'Gaborone lies near the border with South Africa, on the Notwane.'),
    ('Click the country whose capital is Windhoek.', 'NAM', 'Windhoek sits on the central plateau at 1,700 m.'),
    ('Click the country whose capital is Antananarivo.', 'MDG', 'Antananarivo is on Madagascar\'s central highlands.'),
]

for q, a, e in CAPITALS:
    add(q, a, 'world-country', e, ['world-geography', 'capital'], NCERT_HUMAN, 2)

# ------------------------------------------------------------------- the seas
SEAS = [
    ('Click the sea between India\'s west coast and the Arabian peninsula.', 'arabian-sea',
     'The Arabian Sea is the north-western part of the Indian Ocean.', ['indian-ocean']),
    ('Click the bay between India\'s east coast and Myanmar.', 'bay-of-bengal',
     'The Bay of Bengal is the north-eastern arm of the Indian Ocean.', ['indian-ocean']),
    ('Click the narrow sea between Africa and the Arabian peninsula.', 'red-sea',
     'The Red Sea runs through a rift between Africa and Arabia.', ['indian-ocean']),
    ('Click the sea enclosed by Russia, Kazakhstan, Iran, Azerbaijan and Turkmenistan.', 'caspian-sea',
     'The Caspian is the world\'s largest inland water body, with no outlet.', ['lakes']),
    ('Click the gulf between Iran and the Arabian peninsula.', 'persian-gulf',
     'The Persian Gulf holds most of the world\'s proven oil reserves.', ['indian-ocean']),
    ('Click the sea immediately south of New Guinea and north of Australia.', 'arafura-sea',
     'The Arafura Sea lies between Australia and New Guinea, west of Torres Strait.', ['pacific']),
    ('Click the sea between Australia and New Zealand.', 'tasman-sea',
     'The Tasman Sea takes its name from the Dutch explorer Abel Tasman.', ['pacific']),
    ('Click the sea between Japan, Korea and Russia.', 'sea-of-japan',
     'The Sea of Japan is almost closed, which makes it strategically sensitive.', ['pacific']),
    ('Click the sea between the Korean peninsula and China.', 'yellow-sea',
     'The Yellow Sea takes its colour from the silt of the Huang He and Chang Jiang.', ['pacific']),
    ('Click the sea bounded by the Greater Antilles and Central America.', 'caribbean-sea',
     'The Caribbean is a semi-enclosed sea linked to the Gulf of Mexico by the Yucatán Channel.', ['atlantic']),
    ('Click the gulf between the United States and Mexico.', 'gulf-of-mexico',
     'The Gulf of Mexico is fed by the Mississippi and drains into the Caribbean.', ['atlantic']),
    ('Click the gulf between India and Sri Lanka.', 'gulf-of-mannar',
     'The Gulf of Mannar is famous for its coral islands and pearl banks.', ['indian-ocean']),
    ('Click the sea separating Russia\'s far east from Alaska.', 'bering-sea',
     'The Bering Sea is the northernmost part of the Pacific.', ['pacific']),
    ('Click the sea between Italy and the Balkan peninsula.', 'adriatic-sea',
     'The Adriatic is a shallow arm of the Mediterranean.', ['mediterranean']),
    ('Click the sea north of Siberia between Novaya Zemlya and the Taymyr.', 'kara-sea',
     'The Kara Sea is ice-covered for most of the year.', ['arctic']),
    ('Click the gulf between Arnhem Land and Cape York in Australia.', 'gulf-of-carpentaria',
     'The Gulf of Carpentaria is a shallow inland sea of northern Australia.', ['pacific']),
    ('Click the gulf between Saurashtra and mainland Gujarat.', 'gulf-of-kutch',
     'The Gulf of Kutch has some of the highest tides in India.', ['indian-ocean']),
    ('Click the sea between Russia and Alaska\'s Chukotka, north of the Bering Strait.', 'chukchi-sea',
     'The Chukchi Sea is part of the Arctic Ocean, navigable for a few weeks a year.', ['arctic']),
    ('Click the sea that the Danube, Dnieper and Don drain into.', 'black-sea',
     'The Black Sea is enclosed, and its deep water is anoxic below about 150 m.', ['mediterranean']),
]

for q, a, e, t in SEAS:
    add(q, a, 'sea', e, ['world-geography', 'seas'] + t, NCERT_PHYS, 2)

# ---------------------------------------------------------------- the straits
STRAITS = [
    ('Click the chokepoint between the Persian Gulf and the Gulf of Oman.', 'strait-of-hormuz',
     'About a fifth of world oil passes Hormuz; Iran\'s coast forms its north shore.', ['chokepoints']),
    ('Click the chokepoint between the Andaman Sea and the South China Sea.', 'strait-of-malacca',
     'Malacca is the shortest route between the Indian and Pacific oceans.', ['chokepoints']),
    ('Click the strait between India and Sri Lanka.', 'palk-strait',
     'Palk Strait is shallow, with Adam\'s Bridge reef across it.', ['chokepoints']),
    ('Click the strait between the Mediterranean and the Atlantic.', 'strait-of-gibraltar',
     'Gibraltar is 14 km wide at its narrowest and 300 m deep.', ['chokepoints']),
    ('Click the strait between Asia and North America.', 'bering-strait',
     'The Bering Strait is 85 km wide and marks the Arctic Circle\'s gateway to the Pacific.', ['chokepoints']),
    ('Click the strait between mainland Australia and Tasmania.', 'bass-strait',
     'Bass Strait separates Tasmania and carries the Bass Strait oil and gas fields.', ['chokepoints']),
    ('Click the strait between Java and Sumatra.', 'sunda-strait',
     'Sunda Strait is the route Krakatoa\'s 1883 eruption devastated.', ['chokepoints']),
    ('Click the canal that joins the Mediterranean and the Red Sea.', 'suez-canal',
     'Opened in 1869, the Suez Canal saves the voyage around the Cape of Good Hope.', ['chokepoints']),
    ('Click the strait between the Red Sea and the Gulf of Aden.', 'bab-el-mandeb',
     'Bab-el-Mandeb is 26 km wide and lies between Yemen and Djibouti.', ['chokepoints']),
    ('Click the strait between Australia and New Guinea.', 'torres-strait',
     'Torres Strait is shallow and studded with reefs and islands.', ['chokepoints']),
    ('Click the strait that links the Black Sea to the Sea of Marmara.', 'bosphorus',
     'The Bosphorus runs through Istanbul and is one of the world\'s busiest waterways.', ['chokepoints']),
    ('Click the strait between New Zealand\'s North and South Islands.', 'cook-strait',
     'Cook Strait separates Wellington from the Marlborough Sounds.', ['chokepoints']),
    ('Click the canal that joins the Atlantic and the Pacific across Central America.', 'panama-canal',
     'Opened in 1914, the Panama Canal uses locks because of the isthmus\'s height.', ['chokepoints']),
    ('Click the channel between the Sea of Marmara and the Aegean.', 'dardanelles',
     'The Dardanelles is the second of the two straits Turkey controls.', ['chokepoints']),
]

for q, a, e, t in STRAITS:
    add(q, a, 'strait', e, ['world-geography', 'straits'] + t, NCERT_PHYS, 2)

# ---------------------------------------------------------------- the deserts
DESERTS = [
    ('Click the desert that covers most of Rajasthan and Sindh.', 'thar-desert',
     'The Thar is a hot desert on the Indian plate, bounded by the Aravalli and the Indus.', ['asia']),
    ('Click the cold desert of Mongolia and northern China.', 'gobi-desert',
     'The Gobi is a cold desert of the Asian interior, on a high plateau.', ['asia']),
    ('Click the desert that covers most of Botswana and eastern Namibia.', 'kalahari-desert',
     'The Kalahari is a semi-arid sandveld, not a true erg.', ['africa']),
    ('Click the world\'s largest hot desert.', 'sahara',
     'The Sahara runs 5,000 km across North Africa and is expanding southwards.', ['africa']),
    ('Click the world\'s driest desert, on South America\'s Pacific coast.', 'desierto-de-atacama',
     'The Atacama is dry because of the cold Peru current and the Andean rain shadow.', ['south-america']),
    ('Click the desert along Namibia\'s Atlantic coast.', 'namib-desert',
     'The Namib is the world\'s oldest desert and the source of the Skeleton Coast fogs.', ['africa']),
    ('Click Australia\'s largest desert.', 'great-victoria-desert',
     'The Great Victoria Desert stretches across Western and South Australia.', ['australia']),
    ('Click the sand sea that fills the Arabian peninsula\'s south.', 'rub-al-khali',
     'The Rub\' al Khali, the Empty Quarter, is the world\'s largest continuous sand sea.', ['asia']),
    ('Click the desert in China\'s Tarim basin.', 'taklimakan-desert',
     'The Taklimakan lies between the Tian Shan and the Kunlun, inside a rain shadow.', ['asia']),
    ('Click the desert shared by the United States and Mexico.', 'sonoran-desert',
     'The Sonoran is the wettest of the North American deserts and holds the saguaro cactus.', ['north-america']),
    ('Click the desert of eastern Iran and western Afghanistan.', 'lut-desert',
     'The Dasht-e Lut records some of the highest land surface temperatures on Earth.', ['asia']),
    ('Click the desert of the US state of Utah around a salt lake.', 'great-salt-lake-desert',
     'The Great Salt Lake Desert is the bed of prehistoric Lake Bonneville.', ['north-america']),
]

for q, a, e, t in DESERTS:
    add(q, a, 'desert', e, ['world-geography', 'deserts'] + t, NCERT_PHYS, 2)


def main():
    # the answer keys must exist in the data files this atlas ships
    world = os.path.join(HERE, 'data', 'world')
    with open(os.path.join(world, 'countries.geojson'), encoding='utf-8') as fh:
        iso = {f['properties']['iso3'] for f in json.load(fh)['features']}
    with open(os.path.join(world, 'straits.json'), encoding='utf-8') as fh:
        straits = {s['id'] for s in json.load(fh)}
    with open(os.path.join(world, 'seas.geojson'), encoding='utf-8') as fh:
        seas = {f['properties']['id'] for f in json.load(fh)['features']}
    with open(os.path.join(world, 'deserts.geojson'), encoding='utf-8') as fh:
        deserts = {f['properties']['id'] for f in json.load(fh)['features']}
    known = iso | straits | seas | deserts

    bad = [q for q in Q if q['answer_code'] not in known]
    if bad:
        for q in bad:
            print('  unknown answer_code %s (%s)' % (q['answer_code'], q['id']))
        raise SystemExit('%d questions point at a feature this atlas does not ship' % len(bad))

    ids = [q['id'] for q in Q]
    assert len(ids) == len(set(ids)), 'duplicate question id'
    payload = {
        'schema': 'HOW-TO-EXTEND.md §7 (+ optional exam, difficulty)',
        'built': '2026-12-15',
        'count': len(Q),
        'levels': sorted({q['level'] for q in Q}),
        'questions': Q,
    }
    with open(OUT, 'w', encoding='utf-8') as fh:
        json.dump(payload, fh, indent=1, ensure_ascii=False)
    print('wrote %d questions to %s' % (len(Q), os.path.relpath(OUT, HERE)))
    from collections import Counter
    print(Counter(q['level'] for q in Q))


if __name__ == '__main__':
    main()
