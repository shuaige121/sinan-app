#!/usr/bin/env python3
"""Work out the IANA time zone of every city in tmp/place-data/world.json.

Run before build-place-data.mjs:
    uv run --with timezonefinder scripts/build-place-timezones.py

The source data carries a time zone per city, but some are wrong (cities in the
Russian Far East marked Europe/Moscow, Western Australia marked Australia/Sydney).
The zone is therefore taken from the coordinates, and accepted only when it is one
of the zones of that country; otherwise the source value stays.
Mainland China is always Asia/Shanghai: birth records use Beijing time, also in Xinjiang.
"""
import json
import pathlib
from collections import Counter

from timezonefinder import TimezoneFinder

ROOT = pathlib.Path(__file__).resolve().parent.parent
SOURCE = ROOT / 'tmp' / 'place-data' / 'world.json'
TARGET = ROOT / 'tmp' / 'place-data' / 'city-timezones.json'


# Zones that are right for a listed country although its own zone list leaves them out:
# US territories listed under the US, and northern Vietnam, whose history follows Bangkok.
ALSO = {
    'US': {'America/Puerto_Rico', 'America/St_Thomas', 'Pacific/Guam', 'Pacific/Saipan', 'Pacific/Pago_Pago'},
    'VN': {'Asia/Bangkok'},
}

# Cities whose coordinates in the source are those of a namesake elsewhere: id -> (longitude, zone).
FIXED = {
    30620: (12.5683, 'Europe/Copenhagen'),        # Copenhagen, Denmark
    45943: (-61.2736, 'America/Guadeloupe'),      # Saint-François, Guadeloupe
    46192: (55.2885, 'Indian/Reunion'),           # Saint-Leu, La Réunion
    160076: (167.7375, 'Pacific/Kwajalein'),      # Ebeye, Marshall Islands
    160090: (171.0489, 'Pacific/Majuro'),         # Taroa, Marshall Islands
    153557: (-66.5387, 'America/Puerto_Rico'),    # Barceloneta
    153585: (-67.0237, 'America/Puerto_Rico'),    # Isabela
    153590: (-66.8776, 'America/Puerto_Rico'),    # Lares
    153609: (-65.8315, 'America/Puerto_Rico'),    # Río Grande
    153611: (-66.2980, 'America/Puerto_Rico'),    # Salinas
    153615: (-66.9905, 'America/Puerto_Rico'),    # San Sebastián
    153919: (-162.0850, 'America/Nome'),          # Marshall, Alaska
}


def number(value):
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def main():
    finder = TimezoneFinder()
    zones, changed, kept = {}, Counter(), Counter()
    for country in json.loads(SOURCE.read_text()):
        code = country['iso2']
        own = {zone['zoneName'] for zone in country['timezones']} | ALSO.get(code, set())
        for state in country['states']:
            for city in state['cities']:
                source = city['timezone']
                if city['id'] in FIXED:
                    zones[city['id']] = FIXED[city['id']][1]
                    continue
                if code == 'CN':
                    zones[city['id']] = 'Asia/Shanghai'
                    continue
                lat, lng = number(city['latitude']), number(city['longitude'])
                found = finder.timezone_at(lat=lat, lng=lng) if lat is not None and lng is not None else None
                if found and found != source and found in own:
                    changed[(code, source, found)] += 1
                    source = found
                elif found and found != source:
                    kept[(code, source, found)] += 1
                zones[city['id']] = source
    TARGET.write_text(json.dumps({'zones': zones, 'longitudes': {k: v[0] for k, v in FIXED.items()}}))
    print('cities', len(zones), 'corrected', sum(changed.values()), 'source kept', sum(kept.values()))
    for title, rows in (('corrected', changed), ('source kept', kept)):
        print(title)
        for key, count in rows.most_common(18):
            print('  ', *key, count)


if __name__ == '__main__':
    main()
