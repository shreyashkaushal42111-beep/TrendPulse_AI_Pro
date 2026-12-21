from django import template
register = template.Library()

@register.filter
def compact(value):
    number = value or 0
    for limit, suffix in ((10**9,"B"),(10**6,"M"),(1000,"K")):
        if number >= limit:
            return f"{number/limit:.1f}{suffix}"
    return str(number)

